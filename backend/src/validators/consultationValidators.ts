import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  nullableTrimmed,
  optionalDateQuery,
  optionalSearch,
  paginationQuerySchema,
} from './common';
import { isValidDateString } from '../utils/schedule';

export const consultationStatuses = ['draft', 'finalized'] as const;

const consultationAtSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, 'Enter a valid consultation date and time.')
  .refine((value) => {
    const [datePart, timePart] = value.replace('T', ' ').split(' ');
    if (!isValidDateString(datePart) || !timePart) return false;
    const parts = timePart.split(':');
    const [hours, minutes, seconds] = parts.map(Number);
    const secondsValid = parts.length === 2 || (seconds >= 0 && seconds < 60);
    return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60 && secondsValid;
  }, 'Enter a valid consultation date and time.');

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());
const optionalFollowUp = z.preprocess(emptyToUndefined, dateOnlySchema.optional());

const clinicalFields = {
  consultationAt: consultationAtSchema,
  chiefComplaint: z.string().trim().min(2, 'Enter the chief complaint or reason for consultation.').max(255),
  clinicalObservations: nullableTrimmed(4000),
  diagnosis: nullableTrimmed(2000),
  treatmentPlan: nullableTrimmed(2000),
  followUpDate: optionalFollowUp,
  additionalNotes: nullableTrimmed(2000),
};

export const createConsultationSchema = z
  .object({
    patientId: z.coerce.number().int().positive('Select a patient.'),
    appointmentId: optionalPositiveInt,
    admissionId: optionalPositiveInt,
    ...clinicalFields,
    status: z.enum(consultationStatuses).default('draft'),
  })
  .strict();

export const updateConsultationSchema = z
  .object({
    appointmentId: optionalPositiveInt,
    admissionId: optionalPositiveInt,
    ...clinicalFields,
  })
  .strict();

export const amendConsultationSchema = updateConsultationSchema
  .extend({
    amendmentReason: z.string().trim().min(3, 'Explain why this finalized note is being amended.').max(500),
  })
  .strict();

export const listConsultationsQuerySchema = paginationQuerySchema(100, 10)
  .extend({
    patientId: optionalPositiveInt,
    doctorId: optionalPositiveInt,
    search: optionalSearch,
    status: z.preprocess(emptyToUndefined, z.enum(consultationStatuses).optional()),
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type CreateConsultationInput = z.infer<typeof createConsultationSchema>;
export type UpdateConsultationInput = z.infer<typeof updateConsultationSchema>;
export type AmendConsultationInput = z.infer<typeof amendConsultationSchema>;
export type ListConsultationsQuery = z.infer<typeof listConsultationsQuerySchema>;
