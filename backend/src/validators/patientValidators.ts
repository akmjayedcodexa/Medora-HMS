import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  nullableTrimmed,
  optionalEmail,
  optionalPhone,
  optionalSearch,
  paginationQuerySchema,
  phoneSchema,
  requiredName,
} from './common';

export const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'] as const;

/**
 * Optional clinical text: omitted stays undefined (preserve existing value),
 * while blank or null explicitly clears the field to null.
 */
const optionalClinicalText = (max: number) =>
  z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }
    return value;
  }, z.string().max(max).nullable().optional());

const patientBaseObject = z
  .object({
    fullName: requiredName,
    dateOfBirth: dateOnlySchema,
    gender: z.enum(['male', 'female', 'other']),
    phone: phoneSchema,
    email: optionalEmail,
    address: z.string().trim().min(5, 'Address must be at least 5 characters.').max(300),
    bloodGroup: z.enum(bloodGroups).default('unknown'),
    emergencyContactName: nullableTrimmed(120),
    emergencyContactPhone: optionalPhone,
    allergies: optionalClinicalText(500),
    existingConditions: optionalClinicalText(1000),
    medicalHistory: optionalClinicalText(2000),
  })
  .strict();

function refineEmergencyContact(
  data: { emergencyContactName?: string | null; emergencyContactPhone?: string | null },
  ctx: z.RefinementCtx,
): void {
  const hasName = Boolean(data.emergencyContactName);
  const hasPhone = Boolean(data.emergencyContactPhone);
  if (hasName && !hasPhone) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactPhone'], message: 'Add a phone number for the emergency contact.' });
  }
  if (!hasName && hasPhone) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactName'], message: 'Add a name for the emergency contact.' });
  }
}

const patientBaseSchema = patientBaseObject.superRefine(refineEmergencyContact);

const removePhotoField = z.preprocess((value) => {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return value;
}, z.boolean().optional());

export const createPatientSchema = patientBaseSchema;
export const updatePatientSchema = patientBaseObject
  .extend({
    removePhoto: removePhotoField,
    expectedClinicalVersion: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).optional()),
  })
  .superRefine(refineEmergencyContact);

export const updatePatientClinicalSummarySchema = z
  .object({
    version: z.coerce.number().int().min(0, 'Clinical summary version is required.'),
    allergies: optionalClinicalText(500),
    existingConditions: optionalClinicalText(1000),
    medicalHistory: optionalClinicalText(2000),
  })
  .strict()
  .refine(
    (value) => value.allergies !== undefined || value.existingConditions !== undefined || value.medicalHistory !== undefined,
    { message: 'Provide at least one clinical field to update.', path: ['allergies'] },
  );

export const listPatientsQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  status: z.preprocess(emptyToUndefined, z.enum(['active', 'admitted', 'discharged', 'archived']).optional()),
  gender: z.preprocess(emptyToUndefined, z.enum(['male', 'female', 'other']).optional()),
});

export type PatientBodyInput = z.infer<typeof patientBaseSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type PatientClinicalSummaryInput = z.infer<typeof updatePatientClinicalSummarySchema>;
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
