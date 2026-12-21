import { PoolConnection } from 'mysql2/promise';
import { pool } from '../config/db';
import {
  acquireNamedLock,
  findOverlappingAppointments,
  findOverlappingOperations,
  releaseNamedLock,
} from '../repositories/schedulingRepository';
import { AppError } from '../utils/AppError';
import { addMinutesToTime, minutesToTime, timeToMinutes } from '../utils/schedule';

/** Normalise "HH:mm" / "HH:mm:ss" to "HH:mm:ss". */
export function normalizeTime(time: string): string {
  return minutesToTime(timeToMinutes(time));
}

/** Compute an end time from start + duration, converting overflow into a 422. */
export function computeEndTime(startTime: string, durationMinutes: number): string {
  try {
    return addMinutesToTime(startTime, durationMinutes);
  } catch {
    throw AppError.unprocessable('The appointment or operation must end before midnight.', [
      { field: 'startTime', message: 'Start time plus duration must fall within the same day.' },
    ]);
  }
}

/** Restrict scheduling to sensible clinical working windows. */
export function assertWithinWorkingHours(startTime: string, endTime: string, opening: string, closing: string, field = 'startTime'): void {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start < timeToMinutes(opening) || end > timeToMinutes(closing)) {
    throw AppError.unprocessable(`Time must fall between ${opening} and ${closing}.`, [
      { field, message: `Choose a time between ${opening} and ${closing}.` },
    ]);
  }
}

function shortTime(time: string): string {
  return time.slice(0, 5);
}

/**
 * Execute a scheduling mutation under MySQL advisory locks for the target
 * doctor+date and patient+date. The locks are held until the transaction has
 * committed, so two concurrent requests can never both pass conflict checks.
 */
export async function withScheduleLocks<T>(
  keys: { doctorId: number; patientId: number; date: string },
  work: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const lockNames = [`medora:slot:doc:${keys.doctorId}:${keys.date}`, `medora:slot:pat:${keys.patientId}:${keys.date}`];
  const conn = await pool.getConnection();
  const acquired: string[] = [];
  try {
    await conn.beginTransaction();
    for (const name of lockNames) {
      const ok = await acquireNamedLock(name, 5, conn);
      if (!ok) {
        throw AppError.conflict('This time slot is currently being updated by another request. Please try again.', 'SLOT_BUSY');
      }
      acquired.push(name);
    }
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // Preserve the original error.
    }
    throw error;
  } finally {
    for (const name of acquired.reverse()) {
      await releaseNamedLock(name, conn);
    }
    conn.release();
  }
}

export interface SlotCheckInput {
  doctorId: number;
  doctorName: string;
  patientId: number;
  patientName: string;
  date: string;
  startTime: string;
  endTime: string;
  excludeKind?: 'appointment' | 'operation';
  excludeId?: number;
}

/**
 * Detect overlapping scheduled appointments and operations for both the doctor
 * and the patient. Conflicts are reported as 409 with a human-readable reason.
 */
export async function assertSlotAvailable(conn: PoolConnection, input: SlotCheckInput): Promise<void> {
  const appointmentExclusion = input.excludeKind === 'appointment' ? input.excludeId : undefined;
  const operationExclusion = input.excludeKind === 'operation' ? input.excludeId : undefined;
  const slot = { date: input.date, startTime: input.startTime, endTime: input.endTime };

  // --- Doctor conflicts ---
  const doctorAppt = await findOverlappingAppointments({ doctorId: input.doctorId }, { ...slot, excludeId: appointmentExclusion }, conn);
  if (doctorAppt) {
    throw AppError.conflict(
      `Dr. ${input.doctorName} is already booked on ${input.date} from ${shortTime(doctorAppt.startTime)} to ${shortTime(doctorAppt.endTime)} (appointment ${doctorAppt.reference}). Choose another time or doctor.`,
      'DOCTOR_SCHEDULE_CONFLICT',
    );
  }
  const doctorOp = await findOverlappingOperations({ doctorId: input.doctorId }, { ...slot, excludeId: operationExclusion }, conn);
  if (doctorOp) {
    throw AppError.conflict(
      `Dr. ${input.doctorName} is scheduled for ${doctorOp.label} on ${input.date} from ${shortTime(doctorOp.startTime)} to ${shortTime(doctorOp.endTime)}. Choose another time or doctor.`,
      'DOCTOR_SCHEDULE_CONFLICT',
    );
  }

  // --- Patient conflicts ---
  const patientAppt = await findOverlappingAppointments({ patientId: input.patientId }, { ...slot, excludeId: appointmentExclusion }, conn);
  if (patientAppt) {
    throw AppError.conflict(
      `${input.patientName} already has appointment ${patientAppt.reference} on ${input.date} from ${shortTime(patientAppt.startTime)} to ${shortTime(patientAppt.endTime)}.`,
      'PATIENT_SCHEDULE_CONFLICT',
    );
  }
  const patientOp = await findOverlappingOperations({ patientId: input.patientId }, { ...slot, excludeId: operationExclusion }, conn);
  if (patientOp) {
    throw AppError.conflict(
      `${input.patientName} is already scheduled for ${patientOp.label} on ${input.date} from ${shortTime(patientOp.startTime)} to ${shortTime(patientOp.endTime)}.`,
      'PATIENT_SCHEDULE_CONFLICT',
    );
  }
}
