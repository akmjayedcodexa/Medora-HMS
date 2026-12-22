import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/patientRepository';
import { PatientRow } from '../repositories/patientRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { todayISO } from '../utils/schedule';
import { audit } from './auditService';
import { notifyOthers } from './notificationService';
import { ListPatientsQuery, PatientBodyInput } from '../validators/patientValidators';

interface Context {
  userId: number | null;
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
  };
}

export async function listPatients(query: ListPatientsQuery) {
  const result = await repo.listPatients({
    search: query.search,
    status: query.status,
    gender: query.gender,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows, total: result.total, summary: result.summary };
}

export async function getPatientDetail(id: number, db: DbConnection = pool) {
  const patient = await repo.findPatientById(id, db);
  if (!patient) throw AppError.notFound('Patient');
  const history = await repo.getPatientClinicalHistory(id, db);
  return { ...patient, ...history };
}

export async function createPatient(input: PatientBodyInput, ctx: Context) {
  validateDateOfBirth(input.dateOfBirth);
  return withTransaction(async (conn) => {
    const patientCode = generateBusinessCode('PT', 4);
    const id = await repo.insertPatient(
      { ...bodyToRowData(input), patientCode, createdBy: ctx.userId },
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
    return getPatientDetail(id, conn);
  });
}

export async function updatePatient(id: number, input: PatientBodyInput, ctx: Context) {
  validateDateOfBirth(input.dateOfBirth);
  return withTransaction(async (conn) => {
    const existing = await repo.findPatientForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Patient');
    if (existing.status === 'archived') {
      throw AppError.conflict('Archived patients cannot be edited. Restore the patient record first.', 'PATIENT_ARCHIVED');
    }
    await repo.updatePatientRow(id, bodyToRowData(input), conn);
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
    return getPatientDetail(id, conn);
  });
}

export async function archivePatient(id: number, ctx: Context): Promise<void> {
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

export async function restorePatient(id: number, ctx: Context) {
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
    return getPatientDetail(id, conn);
  });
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
