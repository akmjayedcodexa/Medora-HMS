import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/consultationRepository';
import { ConsultationBaseRow, ConsultationContentInput, ConsultationRevisionRow, ConsultationRow } from '../repositories/consultationRepository';
import * as appointmentRepo from '../repositories/appointmentRepository';
import * as admissionRepo from '../repositories/admissionRepository';
import * as patientRepo from '../repositories/patientRepository';
import * as doctorRepo from '../repositories/doctorRepository';
import { AppError } from '../utils/AppError';
import { audit } from './auditService';
import { canDoctorAccessPatient, recordPatientAccessDenied, type CareActor } from './careAccessService';
import {
  AmendConsultationInput,
  CreateConsultationInput,
  ListConsultationsQuery,
  UpdateConsultationInput,
} from '../validators/consultationValidators';

export interface ConsultationActor extends CareActor {
  userId: number | null;
  role?: 'admin' | 'staff' | 'doctor';
  doctorId?: number | null;
  ipAddress?: string | null;
}

export interface ConsultationRevisionDto {
  id: number;
  version: number;
  reason: string;
  changedBy: number | null;
  changedByName: string | null;
  changedAt: string;
  snapshot: Record<string, unknown>;
}

export type ConsultationDto = ConsultationRow & { revisions?: ConsultationRevisionDto[] };

function requireDoctor(actor: ConsultationActor): number {
  if (actor.role !== 'doctor' || !actor.doctorId) {
    throw AppError.forbidden('Only a doctor with a linked clinical profile can perform this action.', 'DOCTOR_REQUIRED');
  }
  return actor.doctorId;
}

function normalizeConsultationAt(value: string): string {
  const [datePart, timePart] = value.trim().replace('T', ' ').split(' ');
  const pieces = timePart.split(':');
  const normalizedTime = pieces.length === 2 ? `${timePart}:00` : timePart;
  return `${datePart} ${normalizedTime}`;
}

async function assertPatientAccess(doctorId: number, patientId: number, actor: ConsultationActor, db: DbConnection = pool): Promise<void> {
  const allowed = await canDoctorAccessPatient(doctorId, patientId, db);
  if (!allowed) {
    await recordPatientAccessDenied(actor, patientId);
    throw AppError.forbidden('You do not have access to this patient record because there is no authorized care relationship.', 'PATIENT_ACCESS_DENIED');
  }
}

async function validateClinicalLinks(
  doctorId: number,
  patientId: number,
  appointmentId: number | null,
  admissionId: number | null,
  db: DbConnection,
): Promise<void> {
  if (appointmentId !== null) {
    const appointment = await appointmentRepo.findAppointmentBaseById(appointmentId, db);
    if (!appointment || appointment.patientId !== patientId || appointment.doctorId !== doctorId || appointment.status === 'cancelled') {
      throw AppError.unprocessable('Select an appointment for this patient that is assigned to you.', [
        { field: 'appointmentId', message: 'Select an appointment for this patient assigned to you.' },
      ]);
    }
  }
  if (admissionId !== null) {
    const admission = await admissionRepo.findAdmissionBaseById(admissionId, db);
    if (!admission || admission.patientId !== patientId || admission.doctorId !== doctorId) {
      throw AppError.unprocessable('Select an admission for this patient that is assigned to you.', [
        { field: 'admissionId', message: 'Select an admission for this patient assigned to you.' },
      ]);
    }
  }
}

function contentFromInput(
  input: UpdateConsultationInput | CreateConsultationInput | AmendConsultationInput,
): ConsultationContentInput {
  return {
    appointmentId: input.appointmentId ?? null,
    admissionId: input.admissionId ?? null,
    consultationAt: normalizeConsultationAt(input.consultationAt),
    chiefComplaint: input.chiefComplaint,
    clinicalObservations: input.clinicalObservations ?? null,
    diagnosis: input.diagnosis ?? null,
    treatmentPlan: input.treatmentPlan ?? null,
    followUpDate: input.followUpDate ?? null,
    additionalNotes: input.additionalNotes ?? null,
  };
}

function snapshotOf(base: ConsultationBaseRow): Record<string, unknown> {
  return {
    appointmentId: base.appointmentId,
    admissionId: base.admissionId,
    consultationAt: base.consultationAt,
    chiefComplaint: base.chiefComplaint,
    clinicalObservations: base.clinicalObservations,
    diagnosis: base.diagnosis,
    treatmentPlan: base.treatmentPlan,
    followUpDate: base.followUpDate,
    additionalNotes: base.additionalNotes,
    status: base.status,
    finalizedAt: base.finalizedAt,
  };
}

function mapRevision(row: ConsultationRevisionRow): ConsultationRevisionDto {
  let snapshot: Record<string, unknown> = {};
  try {
    const parsed = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot;
    if (parsed && typeof parsed === 'object') snapshot = parsed as Record<string, unknown>;
  } catch {
    snapshot = {};
  }
  return {
    id: row.id,
    version: Number(row.version),
    reason: row.reason,
    changedBy: row.changedBy,
    changedByName: row.changedByName,
    changedAt: row.changedAt,
    snapshot,
  };
}

async function detailWithRevisions(id: number, db: DbConnection = pool): Promise<ConsultationDto | null> {
  const consultation = await repo.findConsultationById(id, db);
  if (!consultation) return null;
  const revisions = await repo.listConsultationRevisions(id, db);
  return { ...consultation, revisions: revisions.map(mapRevision) };
}

export async function listConsultationsForPatient(patientId: number, db: DbConnection = pool): Promise<ConsultationRow[]> {
  return repo.listConsultationsByPatient(patientId, db);
}

export async function listConsultations(query: ListConsultationsQuery, actor: ConsultationActor) {
  if (actor.role !== 'admin' && actor.role !== 'doctor') {
    throw AppError.forbidden('You do not have permission to view consultation records.', 'INSUFFICIENT_ROLE');
  }
  const filters: repo.ListConsultationsFilters = {
    patientId: query.patientId,
    doctorId: query.doctorId,
    status: query.status,
    search: query.search,
    from: query.from,
    to: query.to,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  };
  if (actor.role === 'doctor') {
    const doctorId = requireDoctor(actor);
    if (query.patientId) {
      await assertPatientAccess(doctorId, query.patientId, actor);
    } else {
      filters.authorizedDoctorId = doctorId;
    }
  }
  const result = await repo.listConsultations(filters);
  return { items: result.rows, total: result.total };
}

export async function getConsultation(id: number, actor: ConsultationActor): Promise<ConsultationDto> {
  const consultation = await detailWithRevisions(id);
  if (!consultation) throw AppError.notFound('Consultation note');
  if (actor.role === 'doctor') {
    const doctorId = requireDoctor(actor);
    await assertPatientAccess(doctorId, consultation.patientId, actor);
  } else if (actor.role !== 'admin') {
    throw AppError.forbidden('You do not have permission to view consultation records.', 'INSUFFICIENT_ROLE');
  }
  return consultation;
}

export async function createConsultation(input: CreateConsultationInput, actor: ConsultationActor): Promise<ConsultationDto> {
  const doctorId = requireDoctor(actor);
  await assertPatientAccess(doctorId, input.patientId, actor);
  const patient = await patientRepo.findPatientById(input.patientId);
  if (!patient) throw AppError.notFound('Patient');
  const doctor = await doctorRepo.findDoctorById(doctorId);
  if (!doctor) throw AppError.forbidden('Your account is not linked to a valid clinical doctor record.', 'DOCTOR_LINK_INVALID');

  const id = await withTransaction(async (conn) => {
    await validateClinicalLinks(doctorId, input.patientId, input.appointmentId ?? null, input.admissionId ?? null, conn);
    const content = contentFromInput(input);
    const consultationId = await repo.insertConsultation(
      {
        ...content,
        patientId: input.patientId,
        doctorId,
        status: input.status,
        createdBy: actor.userId ?? null,
      },
      conn,
    );
    await audit(
      {
        userId: actor.userId ?? null,
        action: 'consultation.created',
        resourceType: 'consultation',
        resourceId: consultationId,
        description: `Consultation note (${input.status}) created for patient ${patient.patientCode} by Dr. ${doctor.fullName}`,
        ipAddress: actor.ipAddress ?? null,
      },
      conn,
    );
    return consultationId;
  });
  const created = await detailWithRevisions(id);
  if (!created) throw AppError.notFound('Consultation note');
  return created;
}

async function assertAuthorLocked(base: ConsultationBaseRow | null, doctorId: number): Promise<ConsultationBaseRow> {
  if (!base) throw AppError.notFound('Consultation note');
  if (base.doctorId !== doctorId) {
    throw AppError.forbidden('Only the doctor who authored this consultation note can modify it.', 'CONSULTATION_NOT_AUTHOR');
  }
  return base;
}

export async function updateDraftConsultation(id: number, input: UpdateConsultationInput, actor: ConsultationActor): Promise<ConsultationDto> {
  const doctorId = requireDoctor(actor);
  await withTransaction(async (conn) => {
    const base = await assertAuthorLocked(await repo.findConsultationBaseForUpdate(id, conn), doctorId);
    if (base.status !== 'draft') {
      throw AppError.conflict(
        'Finalized consultation notes cannot be overwritten. Submit an amendment with a reason instead.',
        'CONSULTATION_FINALIZED',
      );
    }
    await validateClinicalLinks(doctorId, base.patientId, input.appointmentId ?? null, input.admissionId ?? null, conn);
    await repo.updateConsultationContent(id, contentFromInput(input), conn);
    await audit(
      {
        userId: actor.userId ?? null,
        action: 'consultation.updated',
        resourceType: 'consultation',
        resourceId: id,
        description: `Draft consultation note #${id} updated for patient #${base.patientId}`,
        ipAddress: actor.ipAddress ?? null,
      },
      conn,
    );
  });
  const updated = await detailWithRevisions(id);
  if (!updated) throw AppError.notFound('Consultation note');
  return updated;
}

export async function finalizeConsultation(id: number, actor: ConsultationActor): Promise<ConsultationDto> {
  const doctorId = requireDoctor(actor);
  await withTransaction(async (conn) => {
    const base = await assertAuthorLocked(await repo.findConsultationBaseForUpdate(id, conn), doctorId);
    if (base.status === 'finalized') {
      throw AppError.conflict('This consultation note is already finalized. Use an amendment to correct it.', 'CONSULTATION_ALREADY_FINALIZED');
    }
    await repo.finalizeConsultationRow(id, conn);
    await audit(
      {
        userId: actor.userId ?? null,
        action: 'consultation.finalized',
        resourceType: 'consultation',
        resourceId: id,
        description: `Consultation note #${id} finalized for patient #${base.patientId}`,
        ipAddress: actor.ipAddress ?? null,
      },
      conn,
    );
  });
  const finalized = await detailWithRevisions(id);
  if (!finalized) throw AppError.notFound('Consultation note');
  return finalized;
}

export async function amendConsultation(id: number, input: AmendConsultationInput, actor: ConsultationActor): Promise<ConsultationDto> {
  const doctorId = requireDoctor(actor);
  await withTransaction(async (conn) => {
    const base = await assertAuthorLocked(await repo.findConsultationBaseForUpdate(id, conn), doctorId);
    if (base.status !== 'finalized') {
      throw AppError.conflict('Only finalized consultation notes can be amended. Edit the draft instead.', 'CONSULTATION_NOT_FINALIZED');
    }
    await validateClinicalLinks(doctorId, base.patientId, input.appointmentId ?? null, input.admissionId ?? null, conn);
    const version = (await repo.latestRevisionVersion(id, conn)) + 1;
    await repo.insertConsultationRevision(
      {
        consultationId: id,
        version,
        snapshot: JSON.stringify(snapshotOf(base)),
        reason: input.amendmentReason,
        changedBy: actor.userId ?? null,
      },
      conn,
    );
    await repo.updateConsultationContent(id, contentFromInput(input), conn);
    await audit(
      {
        userId: actor.userId ?? null,
        action: 'consultation.amended',
        resourceType: 'consultation',
        resourceId: id,
        description: `Consultation note #${id} amended (revision v${version}) for patient #${base.patientId}`,
        ipAddress: actor.ipAddress ?? null,
      },
      conn,
    );
  });
  const amended = await detailWithRevisions(id);
  if (!amended) throw AppError.notFound('Consultation note');
  return amended;
}
