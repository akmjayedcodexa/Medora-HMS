import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  optionalClinicalNote,
  optionalDateQuery,
  optionalSearch,
  paginationQuerySchema,
  timeSchema,
} from './common';

export const appointmentDurations = [15, 30, 45, 60, 90, 120] as const;

const durationField = z.coerce
  .number()
  .int()
  .refine((value) => (appointmentDurations as readonly number[]).includes(value), {
    message: 'Duration must be 15, 30, 45, 60, 90 or 120 minutes.',
  });

const appointmentBaseSchema = z.object({
  patientId: z.coerce.number().int().positive('Select a patient.'),
  doctorId: z.coerce.number().int().positive('Select a doctor.'),
  appointmentDate: dateOnlySchema,
  startTime: timeSchema,
  durationMinutes: durationField,
  reason: z.string().trim().min(3, 'Enter a reason for the visit.').max(255),
  notes: optionalClinicalNote(500),
});

export const createAppointmentSchema = appointmentBaseSchema.extend({ durationMinutes: durationField.default(30) }).strict();
export const updateAppointmentSchema = appointmentBaseSchema.strict();

export const appointmentStatusSchema = z
  .object({
    status: z.enum(['completed', 'cancelled', 'no_show']),
  })
  .strict();

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

export const listAppointmentsQuerySchema = paginationQuerySchema(200, 10)
  .extend({
    search: optionalSearch,
    status: z.preprocess(emptyToUndefined, z.enum(['scheduled', 'completed', 'cancelled', 'no_show']).optional()),
    doctorId: optionalPositiveInt,
    patientId: optionalPositiveInt,
    departmentId: optionalPositiveInt,
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type AppointmentBodyInput = z.infer<typeof appointmentBaseSchema>;
export type AppointmentStatusInput = z.infer<typeof appointmentStatusSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
