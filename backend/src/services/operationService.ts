import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/operationRepository';
import { OperationStatus } from '../repositories/operationRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { isFutureSlot } from '../utils/schedule';
import { audit } from './auditService';
import { requireSchedulableDoctor } from './doctorService';
import { notifyOthers } from './notificationService';
import { assertClinicalNoteWriteAllowed, sanitizeOperationForActor, stripOperationSummaryForDoctor } from '../utils/clinicalPrivacy';
import { requireBookablePatient } from './patientService';
import { assertSlotAvailable, assertWithinWorkingHours, computeEndTime, normalizeTime, withScheduleLocks } from './schedulingService';
import { ListOperationsQuery, OperationBodyInput } from '../validators/operationValidators';

interface Context {
  userId: number | null;
  role?: 'admin' | 'staff' | 'doctor';
  doctorId?: number | null;
  ipAddress?: string | null;
}

const THEATRE_OPEN = '07:00';
const THEATRE_CLOSE = '22:00';

function shortTime(time: string): string {
  return time.slice(0, 5);
}

function validateFutureSlot(date: string, startTime: string): void {
  if (!isFutureSlot(date, startTime)) {
    throw AppError.unprocessable('Operations must be scheduled for a future date and time.', [
      { field: 'startTime', message: 'Choose a date and time in the future.' },
    ]);
  }
}

export async function listOperations(query: ListOperationsQuery, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  let doctorId = query.doctorId;
  let summaryDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    if (query.sortBy === 'cost') {
      throw AppError.forbidden('Sorting by financial fields is not available to Doctor accounts.', 'FINANCIAL_ACCESS_DENIED');
    }
    doctorId = actor.doctorId;
    summaryDoctorId = actor.doctorId;
  }
  const result = await repo.listOperations({
    search: query.search,
    status: query.status,
    doctorId,
    patientId: query.patientId,
    from: query.from,
    to: query.to,
    summaryDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  if (actor?.role === 'doctor') {
    return {
      items: result.rows.map((row) => sanitizeOperationForActor(row, actor)),
      total: result.total,
      summary: stripOperationSummaryForDoctor(result.summary),
    };
  }
  return {
    items: result.rows.map((row) => sanitizeOperationForActor(row, actor)),
    total: result.total,
    summary: result.summary,
  };
}

export async function getOperation(id: number, db: DbConnection = pool, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  const operation = await repo.findOperationById(id, db);
  if (!operation) throw AppError.notFound('Operation');
  if (actor?.role === 'doctor' && operation.doctorId !== actor.doctorId) {
    throw AppError.forbidden('You can only view operations assigned to you.', 'OPERATION_ACCESS_DENIED');
  }
  return sanitizeOperationForActor(operation, actor);
}

export async function createOperation(input: OperationBodyInput, ctx: Context) {
  const startTime = normalizeTime(input.startTime);
  const endTime = computeEndTime(startTime, input.durationMinutes);
  assertWithinWorkingHours(startTime, endTime, THEATRE_OPEN, THEATRE_CLOSE);
  validateFutureSlot(input.operationDate, startTime);
  assertClinicalNoteWriteAllowed(ctx.role, input.notes, null, 'Operation notes');

  return withScheduleLocks({ doctorId: input.doctorId, patientId: input.patientId, date: input.operationDate }, async (conn) => {
    // Consistent lock order (patient row before doctor row) avoids deadlocks with admissions.
    const patient = await requireBookablePatient(input.patientId, conn);
    const doctor = await requireSchedulableDoctor(input.doctorId, conn);
    await assertSlotAvailable(conn, {
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      patientId: patient.id,
      patientName: patient.fullName,
      date: input.operationDate,
      startTime,
      endTime,
    });
    const operationCode = generateBusinessCode('OP', 3);
    const id = await repo.insertOperation(
      {
        operationCode,
        patientId: patient.id,
        doctorId: doctor.id,
        operationName: input.operationName,
        operationDate: input.operationDate,
        startTime,
        endTime,
        cost: input.cost,
        notes: input.notes ?? null,
        createdBy: ctx.userId,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'operation.scheduled',
        resourceType: 'operation',
        resourceId: id,
        description: `Operation ${operationCode} (${input.operationName}) scheduled for ${patient.fullName} with Dr. ${doctor.fullName} on ${input.operationDate} at ${shortTime(startTime)}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'operation_scheduled',
        title: 'Operation scheduled',
        message: `${input.operationName} for ${patient.fullName} with Dr. ${doctor.fullName} on ${input.operationDate} at ${shortTime(startTime)}.`,
        link: '/operations',
        excludeUserId: ctx.userId,
        doctorId: doctor.id,
        resourceType: 'operation',
        resourceId: id,
        patientId: patient.id,
      },
      conn,
    );
    return getOperation(id, conn, { role: ctx.role });
  });
}

export async function updateOperation(id: number, input: OperationBodyInput, ctx: Context) {
  const startTime = normalizeTime(input.startTime);
  const endTime = computeEndTime(startTime, input.durationMinutes);
  assertWithinWorkingHours(startTime, endTime, THEATRE_OPEN, THEATRE_CLOSE);
  validateFutureSlot(input.operationDate, startTime);

  const existing = await repo.findOperationBaseById(id);
  if (!existing) throw AppError.notFound('Operation');
  if (existing.status !== 'scheduled') {
    throw AppError.conflict('Only scheduled operations can be edited.', 'OPERATION_NOT_EDITABLE');
  }

  return withScheduleLocks({ doctorId: input.doctorId, patientId: input.patientId, date: input.operationDate }, async (conn) => {
    const locked = await repo.findOperationBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Operation');
    if (locked.status !== 'scheduled') {
      throw AppError.conflict('Only scheduled operations can be edited.', 'OPERATION_NOT_EDITABLE');
    }
    assertClinicalNoteWriteAllowed(ctx.role, input.notes, locked.notes, 'Operation notes');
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
      date: input.operationDate,
      startTime,
      endTime,
      excludeKind: 'operation',
      excludeId: id,
    });
    await repo.updateOperationRow(
      id,
      {
        patientId: patient.id,
        doctorId: doctor.id,
        operationName: input.operationName,
        operationDate: input.operationDate,
        startTime,
        endTime,
        cost: input.cost,
        notes: nextNotes,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'operation.updated',
        resourceType: 'operation',
        resourceId: id,
        description: `Operation ${locked.operationCode} (${input.operationName}) rescheduled/updated for ${patient.fullName} with Dr. ${doctor.fullName} on ${input.operationDate} at ${shortTime(startTime)}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getOperation(id, conn, { role: ctx.role });
  });
}

const STATUS_AUDIT: Record<Exclude<OperationStatus, 'scheduled'>, { action: string; label: string }> = {
  completed: { action: 'operation.completed', label: 'marked as completed' },
  cancelled: { action: 'operation.cancelled', label: 'cancelled' },
};

export async function changeOperationStatus(id: number, status: Exclude<OperationStatus, 'scheduled'>, ctx: Context) {
  return withTransaction(async (conn) => {
    const locked = await repo.findOperationBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Operation');
    if (locked.status !== 'scheduled') {
      throw AppError.conflict(`This operation is already ${locked.status} and cannot be changed.`, 'OPERATION_FINALIZED');
    }
    await repo.updateOperationStatus(id, status, conn);
    const meta = STATUS_AUDIT[status];
    await audit(
      {
        userId: ctx.userId,
        action: meta.action,
        resourceType: 'operation',
        resourceId: id,
        description: `Operation ${locked.operationCode} (${locked.operationName}) ${meta.label}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const detail = await getOperation(id, conn);
    await notifyOthers(
      {
        type: status === 'completed' ? 'operation_completed' : 'operation_cancelled',
        title: status === 'completed' ? 'Operation completed' : 'Operation cancelled',
        message: `${detail.operationName} for ${detail.patientName} with Dr. ${detail.doctorName} on ${detail.operationDate} was ${status}.`,
        link: '/operations',
        excludeUserId: ctx.userId,
        doctorId: detail.doctorId,
        resourceType: 'operation',
        resourceId: id,
        patientId: detail.patientId,
      },
      conn,
    );
    return sanitizeOperationForActor(detail, { role: ctx.role });
  });
}
