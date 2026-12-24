import { z } from 'zod';
import {
  dateOnlySchema,
  emptyToUndefined,
  moneySchema,
  nullableTrimmed,
  optionalDateQuery,
  optionalSearch,
  paginationQuerySchema,
} from './common';

export const billingCategories = ['cabin', 'operation', 'additional_service'] as const;
export const paymentMethods = ['cash', 'card', 'bank_transfer', 'insurance'] as const;

export const invoiceItemSchema = z
  .object({
    category: z.enum(billingCategories),
    description: z.string().trim().min(2, 'Enter a charge description.').max(255),
    quantity: z.coerce.number().int('Quantity must be a whole number.').min(1, 'Quantity must be at least 1.').max(9999),
    unitPrice: moneySchema,
  })
  .strict();

export const createInvoiceSchema = z
  .object({
    patientId: z.coerce.number().int().positive('Select a patient.'),
    admissionId: z.preprocess((value) => (value === '' || value === null ? undefined : value), z.coerce.number().int().positive().optional()),
    dueDate: dateOnlySchema,
    notes: nullableTrimmed(500),
    includeCabinCharge: z.boolean().optional().default(true),
    includeOperationCharges: z.boolean().optional().default(false),
    items: z.array(invoiceItemSchema).max(50, 'An invoice can contain at most 50 manual charge lines.').optional().default([]),
  })
  .strict();

export const updateInvoiceSchema = z
  .object({
    dueDate: dateOnlySchema,
    notes: nullableTrimmed(500),
    items: z.array(invoiceItemSchema).min(1, 'An invoice must contain at least one charge line.').max(50),
  })
  .strict();

export const payInvoiceSchema = z
  .object({
    paymentMethod: z.enum(paymentMethods),
    reference: nullableTrimmed(80),
  })
  .strict();

const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

export const listInvoicesQuerySchema = paginationQuerySchema(100, 10)
  .extend({
    search: optionalSearch,
    status: z.preprocess(emptyToUndefined, z.enum(['unpaid', 'paid', 'overdue']).optional()),
    patientId: optionalPositiveInt,
    paymentMethod: z.preprocess(emptyToUndefined, z.enum(paymentMethods).optional()),
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export const listPaymentsQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  method: z.preprocess(emptyToUndefined, z.enum(paymentMethods).optional()),
});

export type InvoiceItemInput = z.infer<typeof invoiceItemSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;
export type PayInvoiceInput = z.infer<typeof payInvoiceSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
