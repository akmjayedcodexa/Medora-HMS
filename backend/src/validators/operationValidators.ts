import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  moneySchema,
  optionalClinicalNote,
  optionalDateQuery,
  optionalSearch,
  paginationQuerySchema,
  timeSchema,
} from './common';

const operationDurationField = z.coerce
  .number()
  .int()
  .min(30, 'Duration must be at least 30 minutes.')
  .max(480, 'Duration must be at most 8 hours.')
  .refine((value) => value % 15 === 0, { message: 'Duration must be in 15-minute increments.' });

const operationBaseSchema = z.object({
  patientId: z.coerce.number().int().positive('Select a patient.'),
  doctorId: z.coerce.number().int().positive('Select a surgeon.'),
  operationName: z.string().trim().min(3, 'Enter the operation name.').max(180),
  operationDate: dateOnlySchema,
  startTime: timeSchema,
  durationMinutes: operationDurationField,
  cost: moneySchema,
  notes: optionalClinicalNote(500),
});

export const createOperationSchema = operationBaseSchema.extend({ durationMinutes: operationDurationField.default(60) }).strict();
export const updateOperationSchema = operationBaseSchema.strict();

export const operationStatusSchema = z
  .object({
    status: z.enum(['completed', 'cancelled']),
  })
  .strict();

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

export const listOperationsQuerySchema = paginationQuerySchema(100, 10)
  .extend({
    search: optionalSearch,
    status: z.preprocess(emptyToUndefined, z.enum(['scheduled', 'completed', 'cancelled']).optional()),
    doctorId: optionalPositiveInt,
    patientId: optionalPositiveInt,
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type OperationBodyInput = z.infer<typeof operationBaseSchema>;
export type OperationStatusInput = z.infer<typeof operationStatusSchema>;
export type ListOperationsQuery = z.infer<typeof listOperationsQuerySchema>;
