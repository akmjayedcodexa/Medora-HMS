import { z } from 'zod';
import {
  booleanQuery,
  dateOnlySchema,
  emptyToUndefined,
  optionalEmail,
  optionalSearch,
  paginationQuerySchema,
  phoneSchema,
  requiredName,
} from './common';

const doctorBaseSchema = z.object({
  fullName: requiredName,
  licenseNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(4, 'License number must be at least 4 characters.')
    .max(40, 'License number must be at most 40 characters.')
    .regex(/^[A-Z0-9][A-Z0-9/-]*$/, 'Use letters, numbers, hyphens and slashes only.'),
  departmentId: z.coerce.number().int().positive('Select a department.'),
  specialization: z.string().trim().min(2, 'Specialization is required.').max(120),
  qualifications: z.string().trim().min(2, 'Qualifications are required.').max(255),
  email: optionalEmail,
  phone: phoneSchema,
  joinedDate: dateOnlySchema,
});

export const createDoctorSchema = doctorBaseSchema
  .extend({
    availabilityStatus: z.enum(['available', 'on_leave', 'unavailable']).default('available'),
  })
  .strict();

const removePhotoField = z.preprocess((value) => {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return value;
}, z.boolean().optional());

export const updateDoctorSchema = doctorBaseSchema
  .extend({
    /** Set to true to remove an existing profile photo when no new file is uploaded. */
    removePhoto: removePhotoField,
  })
  .strict();

export const doctorAvailabilitySchema = z
  .object({
    availabilityStatus: z.enum(['available', 'on_leave', 'unavailable']),
  })
  .strict();

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

export const listDoctorsQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  departmentId: optionalPositiveInt,
  availability: z.preprocess(emptyToUndefined, z.enum(['available', 'on_leave', 'unavailable']).optional()),
  includeArchived: booleanQuery.default(false),
});

export type CreateDoctorInput = z.infer<typeof createDoctorSchema>;
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;
export type DoctorAvailabilityInput = z.infer<typeof doctorAvailabilitySchema>;
export type ListDoctorsQuery = z.infer<typeof listDoctorsQuerySchema>;
