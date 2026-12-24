import { z } from 'zod';
import {
  emailSchema,
  emptyToUndefined,
  optionalMfaCodeSchema,
  optionalSearch,
  paginationQuerySchema,
  passwordSchema,
  requiredName,
} from './common';

export const createUserSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
    role: z.enum(['admin', 'staff', 'doctor']).default('staff'),
    doctorId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive('Select a doctor record.').optional()),
    // Leave blank to auto-generate a strong temporary password.
    password: z.union([z.literal(''), passwordSchema]).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === 'doctor' && !data.doctorId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['doctorId'], message: 'Select the clinical doctor record to link.' });
    }
    if (data.role !== 'doctor' && data.doctorId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['doctorId'], message: 'Only Doctor accounts can be linked to a clinical doctor record.' });
    }
  });

export const updateUserSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
    role: z.enum(['admin', 'staff', 'doctor']),
    currentPassword: z.preprocess(emptyToUndefined, z.string().min(1).max(128).optional()),
    mfaCode: optionalMfaCodeSchema,
  })
  .strict();

export const listUsersQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  status: z.preprocess(emptyToUndefined, z.enum(['pending', 'active', 'blocked', 'rejected']).optional()),
  role: z.preprocess(emptyToUndefined, z.enum(['admin', 'staff', 'doctor']).optional()),
});

const removePhotoField = z.preprocess((value) => {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return value;
}, z.boolean().optional());

export const updateUserSchemaWithPhoto = updateUserSchema
  .extend({ removePhoto: removePhotoField })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchemaWithPhoto>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
