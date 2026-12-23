import type { UserRole } from '../types/auth';

export interface PrivacyActor {
  role?: UserRole;
}

const ADMISSION_FINANCIAL_FIELDS = ['dailyRate', 'invoiceId', 'invoiceNumber', 'invoiceStatus'] as const;
const OPERATION_FINANCIAL_FIELDS = ['cost'] as const;
const CABIN_FINANCIAL_FIELDS = ['dailyRate'] as const;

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
