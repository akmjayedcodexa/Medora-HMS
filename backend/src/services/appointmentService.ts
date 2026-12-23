import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/appointmentRepository';
import { AppointmentStatus } from '../repositories/appointmentRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { isFutureSlot } from '../utils/schedule';
import { audit } from './auditService';
import { requireSchedulableDoctor } from './doctorService';
import { notifyOthers } from './notificationService';
import { requireBookablePatient } from './patientService';
import { assertSlotAvailable, assertWithinWorkingHours, computeEndTime, normalizeTime, withScheduleLocks } from './schedulingService';
import { AppointmentBodyInput, ListAppointmentsQuery } from '../validators/appointmentValidators';
import { assertClinicalNoteWriteAllowed, sanitizeAppointmentForActor } from '../utils/clinicalPrivacy';

interface Context {
  userId: number | null;
  role?: 'admin' | 'staff' | 'doctor';
  doctorId?: number | null;
  ipAddress?: string | null;
}

const CLINIC_OPEN = '08:00';
const CLINIC_CLOSE = '20:00';

function shortTime(time: string): string {
  return time.slice(0, 5);
}

function validateFutureSlot(date: string, startTime: string): void {
  if (!isFutureSlot(date, startTime)) {
    throw AppError.unprocessable('Appointments must be scheduled for a future date and time.', [
      { field: 'startTime', message: 'Choose a date and time in the future.' },
    ]);
  }
}

export async function listAppointments(query: ListAppointmentsQuery, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  let doctorId = query.doctorId;
  let summaryDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    doctorId = actor.doctorId;
    summaryDoctorId = actor.doctorId;
  }
  const result = await repo.listAppointments({
    search: query.search,
    status: query.status,
    doctorId,
    patientId: query.patientId,
    departmentId: query.departmentId,
    from: query.from,
    to: query.to,
    summaryDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return {
    items: result.rows.map((row) => sanitizeAppointmentForActor(row, actor)),
    total: result.total,
    summary: result.summary,
  };
}

export async function getAppointment(id: number, db: DbConnection = pool, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  const appointment = await repo.findAppointmentById(id, db);
  if (!appointment) throw AppError.notFound('Appointment');
  if (actor?.role === 'doctor' && appointment.doctorId !== actor.doctorId) {
    throw AppError.forbidden('You can only view appointments assigned to you.', 'APPOINTMENT_ACCESS_DENIED');
  }
  return sanitizeAppointmentForActor(appointment, actor);
}

export async function createAppointment(input: AppointmentBodyInput, ctx: Context) {
  const startTime = normalizeTime(input.startTime);
  const endTime = computeEndTime(startTime, input.durationMinutes);
  assertWithinWorkingHours(startTime, endTime, CLINIC_OPEN, CLINIC_CLOSE);
  validateFutureSlot(input.appointmentDate, startTime);
  assertClinicalNoteWriteAllowed(ctx.role, input.notes, null, 'Appointment internal notes');

  return withScheduleLocks({ doctorId: input.doctorId, patientId: input.patientId, date: input.appointmentDate }, async (conn) => {
    // Consistent lock order (patient row before doctor row) avoids deadlocks with admissions.
    const patient = await requireBookablePatient(input.patientId, conn);
    const doctor = await requireSchedulableDoctor(input.doctorId, conn);
    await assertSlotAvailable(conn, {
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      patientId: patient.id,
      patientName: patient.fullName,
      date: input.appointmentDate,
      startTime,
      endTime,
    });
    const appointmentCode = generateBusinessCode('APT', 3);
    const id = await repo.insertAppointment(
      {
        appointmentCode,
        patientId: patient.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        appointmentDate: input.appointmentDate,
        startTime,
        endTime,
        reason: input.reason,
        notes: input.notes ?? null,
        createdBy: ctx.userId,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'appointment.created',
        resourceType: 'appointment',
        resourceId: id,
        description: `Appointment ${appointmentCode} booked for ${patient.fullName} with Dr. ${doctor.fullName} on ${input.appointmentDate} at ${shortTime(startTime)}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'appointment_booked',
        title: 'Appointment booked',
        message: `${patient.fullName} is booked with Dr. ${doctor.fullName} on ${input.appointmentDate} at ${shortTime(startTime)}.`,
        link: '/appointments',
        excludeUserId: ctx.userId,
        doctorId: doctor.id,
        resourceType: 'appointment',
        resourceId: id,
        patientId: patient.id,
      },
      conn,
    );
    return getAppointment(id, conn, { role: ctx.role });
  });
}

export async function updateAppointment(id: number, input: AppointmentBodyInput, ctx: Context) {
  const startTime = normalizeTime(input.startTime);
  const endTime = computeEndTime(startTime, input.durationMinutes);
  assertWithinWorkingHours(startTime, endTime, CLINIC_OPEN, CLINIC_CLOSE);
  validateFutureSlot(input.appointmentDate, startTime);

  const existing = await repo.findAppointmentBaseById(id);
  if (!existing) throw AppError.notFound('Appointment');
  if (existing.status !== 'scheduled') {
    throw AppError.conflict('Only scheduled appointments can be rescheduled or edited.', 'APPOINTMENT_NOT_EDITABLE');
  }

  return withScheduleLocks({ doctorId: input.doctorId, patientId: input.patientId, date: input.appointmentDate }, async (conn) => {
    const locked = await repo.findAppointmentBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Appointment');
    if (locked.status !== 'scheduled') {
      throw AppError.conflict('Only scheduled appointments can be rescheduled or edited.', 'APPOINTMENT_NOT_EDITABLE');
    }
    assertClinicalNoteWriteAllowed(ctx.role, input.notes, locked.notes, 'Appointment internal notes');
    const nextNotes = ctx.role === 'staff'
      ? locked.notes
      : input.notes !== undefined
        ? input.notes
        : locked.notes;
    // Consistent lock order (patient row before doctor row) avoids deadlocks with admissions.
    const patient = await requireBookablePatient(input.patientId, conn);
    const doctor = await requireSchedulableDoctor(input.doctorId, conn);
    await assertSlotAvailable(conn, {
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      patientId: patient.id,
      patientName: patient.fullName,
      date: input.appointmentDate,
      startTime,
      endTime,
      excludeKind: 'appointment',
      excludeId: id,
    });
    await repo.updateAppointmentRow(
      id,
      {
        patientId: patient.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        appointmentDate: input.appointmentDate,
        startTime,
        endTime,
        reason: input.reason,
        notes: nextNotes,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'appointment.updated',
        resourceType: 'appointment',
        resourceId: id,
        description: `Appointment ${locked.appointmentCode} rescheduled for ${patient.fullName} with Dr. ${doctor.fullName} on ${input.appointmentDate} at ${shortTime(startTime)}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getAppointment(id, conn, { role: ctx.role });
  });
}

const STATUS_AUDIT: Record<Exclude<AppointmentStatus, 'scheduled'>, { action: string; label: string }> = {
  completed: { action: 'appointment.completed', label: 'marked as completed' },
  cancelled: { action: 'appointment.cancelled', label: 'cancelled' },
  no_show: { action: 'appointment.no_show', label: 'marked as no-show' },
};

export async function changeAppointmentStatus(id: number, status: Exclude<AppointmentStatus, 'scheduled'>, ctx: Context) {
  return withTransaction(async (conn) => {
    const locked = await repo.findAppointmentBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Appointment');
    if (ctx.role === 'doctor' && locked.doctorId !== ctx.doctorId) {
      throw AppError.forbidden('You can only update the status of appointments assigned to you.', 'APPOINTMENT_ACCESS_DENIED');
    }
    if (locked.status !== 'scheduled') {
      throw AppError.conflict(`This appointment is already ${locked.status.replace('_', '-')} and cannot be changed.`, 'APPOINTMENT_FINALIZED');
    }
    await repo.updateAppointmentStatus(id, status, conn);
    const meta = STATUS_AUDIT[status];
    await audit(
      {
        userId: ctx.userId,
        action: meta.action,
        resourceType: 'appointment',
        resourceId: id,
        description: `Appointment ${locked.appointmentCode} ${meta.label}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const detail = await getAppointment(id, conn);
    if (status === 'cancelled') {
      await notifyOthers(
        {
          type: 'appointment_cancelled',
          title: 'Appointment cancelled',
          message: `${detail.patientName}'s appointment with Dr. ${detail.doctorName} on ${detail.appointmentDate} at ${shortTime(detail.startTime)} was cancelled.`,
          link: '/appointments',
          excludeUserId: ctx.userId,
          doctorId: detail.doctorId,
          resourceType: 'appointment',
          resourceId: id,
          patientId: detail.patientId,
        },
        conn,
      );
    }
    return sanitizeAppointmentForActor(detail, { role: ctx.role });
  });
}
