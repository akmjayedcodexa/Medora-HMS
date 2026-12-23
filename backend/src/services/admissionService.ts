import { DbConnection, pool, withTransaction } from '../config/db';
import * as admissionRepo from '../repositories/admissionRepository';
import * as patientRepo from '../repositories/patientRepository';
import * as cabinRepo from '../repositories/cabinRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { todayISO } from '../utils/schedule';
import { audit } from './auditService';
import { requireSchedulableDoctor } from './doctorService';
import { notifyOthers } from './notificationService';
import { assertClinicalNoteWriteAllowed, sanitizeAdmissionForActor } from '../utils/clinicalPrivacy';
import { CreateAdmissionInput, DischargeInput, ListAdmissionsQuery } from '../validators/admissionValidators';

interface Context {
  userId: number | null;
  role?: 'admin' | 'staff' | 'doctor';
  ipAddress?: string | null;
}

export async function listAdmissions(query: ListAdmissionsQuery, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  let doctorId = query.doctorId;
  let summaryDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    doctorId = actor.doctorId;
    summaryDoctorId = actor.doctorId;
  }
  const result = await admissionRepo.listAdmissions({
    search: query.search,
    status: query.status,
    patientId: query.patientId,
    doctorId,
    cabinId: query.cabinId,
    from: query.from,
    to: query.to,
    summaryDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  const items = result.rows.map((row) => sanitizeAdmissionForActor(row, actor));
  return { items, total: result.total, summary: result.summary };
}

export async function getAdmission(id: number, db: DbConnection = pool, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  const admission = await admissionRepo.findAdmissionById(id, db);
  if (!admission) throw AppError.notFound('Admission');
  if (actor?.role === 'doctor' && admission.doctorId !== actor.doctorId) {
    throw AppError.forbidden('You can only view admissions assigned to you.', 'ADMISSION_ACCESS_DENIED');
  }
  return sanitizeAdmissionForActor(admission, actor);
}

/**
 * Admission workflow executed in one transaction. The patient row and then the
 * cabin row are locked FOR UPDATE in a fixed order. A second concurrent
 * admission for the same cabin waits on the lock, then observes the committed
 * "occupied" status and fails with 409 — preventing double allocation.
 */
export async function admitPatient(input: CreateAdmissionInput, ctx: Context) {
  if (input.expectedDischargeDate) {
    const today = todayISO();
    if (input.expectedDischargeDate < today) {
      throw AppError.unprocessable('Expected discharge date cannot be in the past.', [
        { field: 'expectedDischargeDate', message: 'Expected discharge date must be today or later.' },
      ]);
    }
  }
  assertClinicalNoteWriteAllowed(ctx.role, input.notes, null, 'Admission notes');

  return withTransaction(async (conn) => {
    // 1. Lock the patient row first (also serialises admissions for this patient).
    const patient = await patientRepo.findPatientForUpdate(input.patientId, conn);
    if (!patient) {
      throw AppError.unprocessable('The selected patient does not exist.', [{ field: 'patientId', message: 'Select an existing patient.' }]);
    }
    if (patient.status === 'archived') {
      throw AppError.conflict(`${patient.fullName} is archived and cannot be admitted.`, 'PATIENT_ARCHIVED');
    }
    const activeForPatient = await admissionRepo.findActiveAdmissionByPatient(patient.id, conn);
    if (patient.status === 'admitted' || activeForPatient) {
      throw AppError.conflict(
        `${patient.fullName} is already admitted${activeForPatient ? ` (${activeForPatient.admissionCode})` : ''}. Discharge the current stay before admitting again.`,
        'PATIENT_ALREADY_ADMITTED',
      );
    }

    // 2. Lock the cabin row. Locking read sees the latest committed status.
    const cabin = await cabinRepo.findCabinForUpdate(input.cabinId, conn);
    if (!cabin) {
      throw AppError.unprocessable('The selected cabin does not exist.', [{ field: 'cabinId', message: 'Select an existing cabin.' }]);
    }
    if (cabin.status === 'occupied') {
      throw AppError.conflict(`Cabin ${cabin.cabinNumber} is already occupied. Please choose an available cabin.`, 'CABIN_OCCUPIED');
    }
    if (cabin.status === 'maintenance') {
      throw AppError.conflict(`Cabin ${cabin.cabinNumber} is under maintenance and cannot be allocated.`, 'CABIN_UNAVAILABLE');
    }

    // 3. Attending doctor must be active and available.
    const doctor = await requireSchedulableDoctor(input.doctorId, conn);

    // 4. Create the stay, then update both dependent statuses atomically.
    const admissionCode = generateBusinessCode('ADM', 3);
    const id = await admissionRepo.insertAdmission(
      {
        admissionCode,
        patientId: patient.id,
        cabinId: cabin.id,
        doctorId: doctor.id,
        expectedDischargeDate: input.expectedDischargeDate ?? null,
        admissionReason: input.admissionReason,
        notes: input.notes ?? null,
        createdBy: ctx.userId,
      },
      conn,
    );
    await cabinRepo.updateCabinStatus(cabin.id, 'occupied', conn);
    await patientRepo.updatePatientStatus(patient.id, 'admitted', conn);

    await audit(
      {
        userId: ctx.userId,
        action: 'admission.created',
        resourceType: 'admission',
        resourceId: id,
        description: `${patient.fullName} (${patient.patientCode}) admitted to cabin ${cabin.cabinNumber} under Dr. ${doctor.fullName} — ${admissionCode}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'patient_admitted',
        title: 'Patient admitted',
        message: `${patient.fullName} was admitted to cabin ${cabin.cabinNumber} under Dr. ${doctor.fullName}.`,
        link: '/admissions',
        excludeUserId: ctx.userId,
        doctorId: doctor.id,
        resourceType: 'admission',
        resourceId: id,
        patientId: patient.id,
      },
      conn,
    );
    return getAdmission(id, conn, { role: ctx.role });
  });
}

/**
 * Discharge transaction. Locks are acquired in the same order as admission
 * (patient → cabin → admission) to avoid deadlocks, then the cabin is released.
 */
export async function dischargePatient(id: number, input: DischargeInput, ctx: Context) {
  const base = await admissionRepo.findAdmissionBaseById(id);
  if (!base) throw AppError.notFound('Admission');
  if (base.status === 'discharged') {
    throw AppError.conflict('This patient has already been discharged.', 'ADMISSION_ALREADY_DISCHARGED');
  }
  assertClinicalNoteWriteAllowed(ctx.role, input.dischargeNotes, null, 'Discharge summary');

  return withTransaction(async (conn) => {
    const patient = await patientRepo.findPatientForUpdate(base.patientId, conn);
    const cabin = await cabinRepo.findCabinForUpdate(base.cabinId, conn);
    const locked = await admissionRepo.findAdmissionBaseForUpdate(id, conn);
    if (!patient || !cabin || !locked) throw AppError.notFound('Admission');
    if (locked.status !== 'admitted') {
      throw AppError.conflict('This patient has already been discharged.', 'ADMISSION_ALREADY_DISCHARGED');
    }

    await admissionRepo.markAdmissionDischarged(id, input.dischargeNotes ?? null, conn);
    await cabinRepo.updateCabinStatus(cabin.id, 'available', conn);
    await patientRepo.updatePatientStatus(patient.id, 'discharged', conn);

    await audit(
      {
        userId: ctx.userId,
        action: 'admission.discharged',
        resourceType: 'admission',
        resourceId: id,
        description: `${patient.fullName} (${patient.patientCode}) discharged from cabin ${cabin.cabinNumber}; cabin released — ${locked.admissionCode}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'patient_discharged',
        title: 'Patient discharged',
        message: `${patient.fullName} was discharged from cabin ${cabin.cabinNumber}. The cabin is now available.`,
        link: '/admissions',
        excludeUserId: ctx.userId,
        doctorId: locked.doctorId,
        resourceType: 'admission',
        resourceId: id,
        patientId: locked.patientId,
      },
      conn,
    );
    return getAdmission(id, conn, { role: ctx.role });
  });
}
