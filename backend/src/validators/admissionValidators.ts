import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  optionalClinicalNote,
  optionalDateQuery,
  optionalSearch,
  paginationQuerySchema,
} from './common';

export const createAdmissionSchema = z
  .object({
    patientId: z.coerce.number().int().positive('Select a patient.'),
    cabinId: z.coerce.number().int().positive('Select an available cabin.'),
    doctorId: z.coerce.number().int().positive('Select an attending doctor.'),
    expectedDischargeDate: z.preprocess(emptyToUndefined, dateOnlySchema.optional()),
    admissionReason: z.string().trim().min(3, 'Enter the reason for admission.').max(255),
    notes: optionalClinicalNote(500),
  })
  .strict();

export const dischargeSchema = z
  .object({
    dischargeNotes: optionalClinicalNote(500),
  })
  .strict();

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

export const listAdmissionsQuerySchema = paginationQuerySchema(100, 10)
  .extend({
    search: optionalSearch,
    status: z.preprocess(emptyToUndefined, z.enum(['admitted', 'discharged']).optional()),
    patientId: optionalPositiveInt,
    doctorId: optionalPositiveInt,
    cabinId: optionalPositiveInt,
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type CreateAdmissionInput = z.infer<typeof createAdmissionSchema>;
export type DischargeInput = z.infer<typeof dischargeSchema>;
export type ListAdmissionsQuery = z.infer<typeof listAdmissionsQuerySchema>;
