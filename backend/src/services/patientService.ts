import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/patientRepository';
import { PatientRow } from '../repositories/patientRepository';
import * as consultationRepo from '../repositories/consultationRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { todayISO } from '../utils/schedule';
import { audit } from './auditService';
import { notifyOthers } from './notificationService';
import { canDoctorAccessPatient, recordPatientAccessDenied } from './careAccessService';
import { ListPatientsQuery, PatientBodyInput } from '../validators/patientValidators';
import type { UserRole } from '../types/auth';
import { deleteManagedProfilePhoto } from '../utils/profilePhoto';

export interface PatientContext {
  userId: number | null;
  role?: UserRole;
  doctorId?: number | null;
  ipAddress?: string | null;
}

function validateDateOfBirth(dateOfBirth: string): void {
  const today = todayISO();
  if (dateOfBirth > today) {
    throw AppError.unprocessable('Date of birth cannot be in the future.', [
      { field: 'dateOfBirth', message: 'Date of birth cannot be in the future.' },
    ]);
  }
  if (isOlderThanYears(dateOfBirth, today, 130)) {
    throw AppError.unprocessable('Please check the date of birth; the age exceeds 130 years.', [
      { field: 'dateOfBirth', message: 'Date of birth is not plausible.' },
    ]);
  }
}

/** True when dateOfBirth lies before the calendar date exactly `years` before today. */
export function isOlderThanYears(dateOfBirth: string, today: string, years: number): boolean {
  const [ty, tm, td] = today.split('-').map(Number);
  const targetYear = ty - years;
  const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const day = tm === 2 && td === 29 && !isLeap(targetYear) ? 28 : td;
  const cutoff = `${targetYear}-${String(tm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return dateOfBirth < cutoff;
}

function bodyToRowData(input: PatientBodyInput) {
  return {
    fullName: input.fullName,
    dateOfBirth: input.dateOfBirth,
    gender: input.gender,
    phone: input.phone,
    email: input.email ?? null,
    address: input.address,
    bloodGroup: input.bloodGroup,
    emergencyContactName: input.emergencyContactName ?? null,
    emergencyContactPhone: input.emergencyContactPhone ?? null,
    allergies: input.allergies ?? null,
    existingConditions: input.existingConditions ?? null,
    medicalHistory: input.medicalHistory ?? null,
  };
}

export async function listPatients(query: ListPatientsQuery, actor?: PatientContext) {
  let authorizedDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) {
      throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    }
    authorizedDoctorId = actor.doctorId;
  }
  const result = await repo.listPatients({
    search: query.search,
    status: query.status,
    gender: query.gender,
    authorizedDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows, total: result.total, summary: result.summary };
}

async function assertDoctorPatientAccess(doctorId: number, patientId: number, actor: PatientContext, db: DbConnection = pool): Promise<void> {
  const allowed = await canDoctorAccessPatient(doctorId, patientId, db);
  if (!allowed) {
    await recordPatientAccessDenied(actor, patientId);
    throw AppError.forbidden('You do not have access to this patient record because there is no authorized care relationship.', 'PATIENT_ACCESS_DENIED');
  }
}

export async function getPatientDetail(id: number, db: DbConnection = pool, actor?: PatientContext) {
  const patient = await repo.findPatientById(id, db);
  if (!patient) throw AppError.notFound('Patient');
  const isDoctor = actor?.role === 'doctor';
  if (isDoctor) {
    if (!actor?.doctorId) {
      throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    }
    await assertDoctorPatientAccess(actor.doctorId, id, actor, db);
  }
  const includeClinical = !actor || actor.role === 'admin' || actor.role === 'doctor';
  const includeBilling = !isDoctor;
  const history = await repo.getPatientClinicalHistory(id, db, { includeBilling });
  const consultations = includeClinical ? await consultationRepo.listConsultationsByPatient(id, db) : [];
  const maskedPatient =
    actor?.role === 'staff'
      ? { ...patient, allergies: null, existingConditions: null, medicalHistory: null }
      : patient;
  return { ...maskedPatient, ...history, consultations };
}

export async function createPatient(input: PatientBodyInput, ctx: PatientContext, photoPath: string | null = null) {
  if (ctx.role === 'doctor') {
    throw AppError.forbidden('Doctors cannot create patient records.', 'INSUFFICIENT_ROLE');
  }
  validateDateOfBirth(input.dateOfBirth);
  const base = bodyToRowData(input);
  // Non-clinical staff cannot set clinical history fields during registration.
  const data = ctx.role === 'staff' ? { ...base, allergies: null, existingConditions: null, medicalHistory: null } : base;
  return withTransaction(async (conn) => {
    const patientCode = generateBusinessCode('PT', 4);
    const id = await repo.insertPatient(
      { ...data, photoPath, patientCode, createdBy: ctx.userId },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'patient.created',
        resourceType: 'patient',
        resourceId: id,
        description: `Patient ${input.fullName} registered with ID ${patientCode}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    if (photoPath) {
      await audit(
        {
          userId: ctx.userId,
          action: 'patient.photo_updated',
          resourceType: 'patient',
          resourceId: id,
          description: `Profile photo updated for patient ${patientCode}`,
          ipAddress: ctx.ipAddress ?? null,
        },
        conn,
      );
    }
    await notifyOthers(
      {
        type: 'patient_registered',
        title: 'New patient registered',
        message: `${input.fullName} was registered as a patient (${patientCode}).`,
        link: `/patients/${id}`,
        excludeUserId: ctx.userId,
      },
      conn,
    );
    return getPatientDetail(id, conn, ctx);
  });
}

export async function updatePatient(id: number, input: PatientBodyInput & { removePhoto?: boolean }, ctx: PatientContext, newPhotoPath: string | null = null) {
  if (ctx.role === 'doctor') {
    throw AppError.forbidden('Doctors cannot edit patient records.', 'INSUFFICIENT_ROLE');
  }
  validateDateOfBirth(input.dateOfBirth);
  const base = bodyToRowData(input);
  const result = await withTransaction(async (conn) => {
    const existing = await repo.findPatientForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Patient');
    if (existing.status === 'archived') {
      throw AppError.conflict('Archived patients cannot be edited. Restore the patient record first.', 'PATIENT_ARCHIVED');
    }
    // Preserve clinical-summary fields when non-clinical staff edit demographics/contact details.
    const clinical =
      ctx.role === 'staff'
        ? { allergies: existing.allergies, existingConditions: existing.existingConditions, medicalHistory: existing.medicalHistory }
        : { allergies: base.allergies, existingConditions: base.existingConditions, medicalHistory: base.medicalHistory };
    const nextPhotoPath = newPhotoPath ?? (input.removePhoto ? null : existing.photoPath);
    await repo.updatePatientRow(
      id,
      { ...base, ...clinical, photoPath: nextPhotoPath },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'patient.updated',
        resourceType: 'patient',
        resourceId: id,
        description: `Patient record for ${input.fullName} (${existing.patientCode}) updated`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const photoChanged = nextPhotoPath !== existing.photoPath;
    if (photoChanged) {
      await audit(
        {
          userId: ctx.userId,
          action: nextPhotoPath ? 'patient.photo_updated' : 'patient.photo_removed',
          resourceType: 'patient',
          resourceId: id,
          description: `Profile photo ${nextPhotoPath ? 'updated' : 'removed'} for patient ${existing.patientCode}`,
          ipAddress: ctx.ipAddress ?? null,
        },
        conn,
      );
    }
    const detail = await getPatientDetail(id, conn, ctx);
    return { detail, previousPhotoPath: existing.photoPath, nextPhotoPath };
  });
  if (result.previousPhotoPath && result.previousPhotoPath !== result.nextPhotoPath) {
    await deleteManagedProfilePhoto('patient', result.previousPhotoPath);
  }
  return result.detail;
}

export async function archivePatient(id: number, ctx: PatientContext): Promise<void> {
  if (ctx.role === 'doctor') throw AppError.forbidden('Doctors cannot archive patient records.', 'INSUFFICIENT_ROLE');
  await withTransaction(async (conn) => {
    // Lock the patient row so archive cannot race with a new booking, admission or invoice.
    const existing = await repo.findPatientForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Patient');
    if (existing.status === 'archived') {
      throw AppError.conflict('This patient record is already archived.', 'PATIENT_ALREADY_ARCHIVED');
    }
    const blockers = await repo.countPatientArchiveBlockers(id, conn);
    const issues: string[] = [];
    if (blockers.activeAdmission > 0) issues.push('an active inpatient admission');
    if (blockers.upcomingAppointments > 0) issues.push(`${blockers.upcomingAppointments} upcoming appointment(s)`);
    if (blockers.scheduledOperations > 0) issues.push(`${blockers.scheduledOperations} scheduled operation(s)`);
    if (blockers.unpaidInvoices > 0) issues.push(`${blockers.unpaidInvoices} unpaid invoice(s)`);
    if (issues.length > 0) {
      throw AppError.conflict(
        `${existing.fullName} cannot be archived while there is ${issues.join(', ')}. Resolve these items first to preserve medical and billing history.`,
        'PATIENT_HAS_ACTIVE_RECORDS',
      );
    }
    await repo.setPatientArchived(id, true, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'patient.archived',
        resourceType: 'patient',
        resourceId: id,
        description: `Patient ${existing.fullName} (${existing.patientCode}) archived; clinical and billing history preserved`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
  });
}

export async function restorePatient(id: number, ctx: PatientContext) {
  if (ctx.role === 'doctor') throw AppError.forbidden('Doctors cannot restore patient records.', 'INSUFFICIENT_ROLE');
  return withTransaction(async (conn) => {
    const existing = await repo.findPatientForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Patient');
    if (existing.status !== 'archived') {
      throw AppError.conflict('This patient record is not archived.', 'PATIENT_NOT_ARCHIVED');
    }
    await repo.setPatientArchived(id, false, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'patient.restored',
        resourceType: 'patient',
        resourceId: id,
        description: `Patient ${existing.fullName} (${existing.patientCode}) restored from archive`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getPatientDetail(id, conn, ctx);
  });
}

export async function getPatientPhotoReference(id: number, actor: PatientContext): Promise<string | null> {
  const patient = await repo.findPatientById(id);
  if (!patient) throw AppError.notFound('Patient');
  if (actor.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    await assertDoctorPatientAccess(actor.doctorId, id, actor);
  }
  return patient.photoPath;
}

/** Used by appointment, admission, operation and invoice services. */
export async function requireBookablePatient(
  id: number,
  db: DbConnection,
): Promise<PatientRow> {
  // Locking read: serialises new clinical/financial activity with archive/restore.
  const patient = await repo.findPatientForUpdate(id, db);
  if (!patient) {
    throw AppError.unprocessable('The selected patient does not exist.', [{ field: 'patientId', message: 'Select an existing patient.' }]);
  }
  if (patient.status === 'archived') {
    throw AppError.conflict(`${patient.fullName} is archived and cannot be used for new clinical activity.`, 'PATIENT_ARCHIVED');
  }
  return patient;
}
