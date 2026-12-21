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

const patientBaseSchema = z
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
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasName = Boolean(data.emergencyContactName);
    const hasPhone = Boolean(data.emergencyContactPhone);
    if (hasName && !hasPhone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactPhone'], message: 'Add a phone number for the emergency contact.' });
    }
    if (!hasName && hasPhone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactName'], message: 'Add a name for the emergency contact.' });
    }
  });

export const createPatientSchema = patientBaseSchema;
export const updatePatientSchema = patientBaseSchema;

export const listPatientsQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  status: z.preprocess(emptyToUndefined, z.enum(['active', 'admitted', 'discharged', 'archived']).optional()),
  gender: z.preprocess(emptyToUndefined, z.enum(['male', 'female', 'other']).optional()),
});

export type PatientBodyInput = z.infer<typeof patientBaseSchema>;
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
