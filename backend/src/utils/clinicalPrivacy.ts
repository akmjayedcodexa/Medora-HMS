import type { UserRole } from '../types/auth';
import { AppError } from './AppError';

export interface PrivacyActor {
  role?: UserRole;
}

const ADMISSION_FINANCIAL_FIELDS = ['dailyRate', 'invoiceId', 'invoiceNumber', 'invoiceStatus'] as const;
const OPERATION_FINANCIAL_FIELDS = ['cost'] as const;
const CABIN_FINANCIAL_FIELDS = ['dailyRate'] as const;
const STAFF_APPOINTMENT_NOTE_FIELDS = ['notes'] as const;
const STAFF_ADMISSION_NOTE_FIELDS = ['notes', 'dischargeNotes'] as const;
const STAFF_OPERATION_NOTE_FIELDS = ['notes'] as const;

function omitFields<T extends object>(row: T, fields: readonly string[]): T {
  const clone = { ...row } as unknown as Record<string, unknown>;
  for (const field of fields) delete clone[field];
  return clone as unknown as T;
}

/** Remove restricted clinical-summary fields for non-clinical staff responses. */
export function maskPatientClinicalFields<
  T extends { allergies?: unknown; existingConditions?: unknown; medicalHistory?: unknown },
>(patient: T, actor?: PrivacyActor): T {
  if (actor?.role !== 'staff') return patient;
  return { ...patient, allergies: null, existingConditions: null, medicalHistory: null };
}

export function stripAdmissionFinancials<T extends object>(admission: T): T {
  return omitFields(admission, ADMISSION_FINANCIAL_FIELDS);
}

export function stripOperationFinancials<T extends object>(operation: T): T {
  return omitFields(operation, OPERATION_FINANCIAL_FIELDS);
}

export function stripCabinFinancials<T extends object>(cabin: T): T {
  return omitFields(cabin, CABIN_FINANCIAL_FIELDS);
}

export function stripOperationSummaryForDoctor<T extends object>(summary: T): T {
  const clone = { ...summary } as unknown as Record<string, unknown>;
  delete clone.completedValue;
  return clone as unknown as T;
}


/** Staff responses omit free-text clinical notes while preserving operational fields. */
export function stripStaffAppointmentNotes<T extends object>(appointment: T): T {
  return omitFields(appointment, STAFF_APPOINTMENT_NOTE_FIELDS);
}

export function stripStaffAdmissionNotes<T extends object>(admission: T): T {
  return omitFields(admission, STAFF_ADMISSION_NOTE_FIELDS);
}

export function stripStaffOperationNotes<T extends object>(operation: T): T {
  return omitFields(operation, STAFF_OPERATION_NOTE_FIELDS);
}

export function sanitizeAppointmentForActor<T extends object>(appointment: T, actor?: PrivacyActor): T {
  return actor?.role === 'staff' ? stripStaffAppointmentNotes(appointment) : appointment;
}

export function sanitizeAdmissionForActor<T extends object>(admission: T, actor?: PrivacyActor): T {
  if (actor?.role === 'doctor') return stripAdmissionFinancials(admission);
  if (actor?.role === 'staff') return stripStaffAdmissionNotes(admission);
  return admission;
}

export function sanitizeOperationForActor<T extends object>(operation: T, actor?: PrivacyActor): T {
  if (actor?.role === 'doctor') return stripOperationFinancials(operation);
  if (actor?.role === 'staff') return stripStaffOperationNotes(operation);
  return operation;
}

/**
 * Central role-aware filter for the patient profile response. Administrators
 * receive the complete record; staff lose clinical-summary fields and
 * consultation notes; doctors keep clinical content for their scoped patients
 * but lose billing fields embedded in admissions/operations/invoices.
 */
export function filterPatientDetailForActor<
  T extends {
    appointments: unknown[];
    admissions: any[];
    operations: any[];
    invoices: any[];
    consultations: any[];
  },
  >(detail: T, actor?: PrivacyActor): T {
  if (!actor) return detail;
  if (actor.role === 'staff') {
    return {
      ...detail,
      allergies: null,
      existingConditions: null,
      medicalHistory: null,
      appointments: detail.appointments.map((appointment) => stripStaffAppointmentNotes(appointment as object)),
      admissions: detail.admissions.map((admission) => stripStaffAdmissionNotes(admission)),
      operations: detail.operations.map((operation) => stripStaffOperationNotes(operation)),
      consultations: [],
    } as T;
  }
  if (actor.role === 'doctor') {
    return {
      ...detail,
      admissions: detail.admissions.map((admission) => stripAdmissionFinancials(admission)),
      operations: detail.operations.map((operation) => stripOperationFinancials(operation)),
      invoices: [],
    } as T;
  }
  return detail;
}

/**
 * Clinical free-text notes (appointment internal notes, admission/discharge
 * notes and operation notes) are readable/writable by administrators and
 * doctors only. Staff updates that omit the field leave existing notes intact;
 * attempts to add, change or clear a note are rejected server-side.
 */
export function assertClinicalNoteWriteAllowed(
  role: UserRole | undefined,
  provided: string | null | undefined,
  existing: string | null | undefined,
  fieldLabel = 'Clinical notes',
): void {
  if (role !== 'staff') return;
  if (provided === undefined) return;
  if (provided === (existing ?? null)) return;
  throw new AppError(403, 'CLINICAL_NOTE_RESTRICTED', `${fieldLabel} can only be updated by authorized clinical or administrative users.`, [
    { field: 'notes', message: `${fieldLabel} are restricted for non-clinical staff.` },
  ]);
}
