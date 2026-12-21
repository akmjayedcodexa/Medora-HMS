import { z } from 'zod';
import { emptyToUndefined, moneySchema, nullableTrimmed, optionalSearch, paginationQuerySchema } from './common';

export const cabinTypes = ['general', 'vip', 'icu'] as const;
export const cabinStatuses = ['available', 'occupied', 'maintenance'] as const;

const cabinBaseSchema = z.object({
  cabinNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Cabin number is required.')
    .max(16, 'Cabin number must be at most 16 characters.')
    .regex(/^[A-Z0-9][A-Z0-9-]*$/, 'Use letters, numbers and hyphens only.'),
  floor: z.coerce.number().int().min(0, 'Floor cannot be negative.').max(100, 'Floor must be 100 or below.'),
  cabinType: z.enum(cabinTypes),
  dailyRate: moneySchema,
  notes: nullableTrimmed(255),
});

export const createCabinSchema = cabinBaseSchema
  .extend({
    status: z.enum(['available', 'maintenance']).default('available'),
  })
  .strict();

export const updateCabinSchema = cabinBaseSchema
  .extend({
    status: z.enum(['available', 'maintenance']).optional(),
  })
  .strict();

export const cabinStatusSchema = z
  .object({
    status: z.enum(['available', 'maintenance']),
  })
  .strict();

export const listCabinsQuerySchema = paginationQuerySchema(200, 100).extend({
  search: optionalSearch,
  status: z.preprocess(emptyToUndefined, z.enum(cabinStatuses).optional()),
  cabinType: z.preprocess(emptyToUndefined, z.enum(cabinTypes).optional()),
  floor: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(100).optional()),
});

export type CreateCabinInput = z.infer<typeof createCabinSchema>;
export type UpdateCabinInput = z.infer<typeof updateCabinSchema>;
export type CabinStatusInput = z.infer<typeof cabinStatusSchema>;
export type ListCabinsQuery = z.infer<typeof listCabinsQuerySchema>;
