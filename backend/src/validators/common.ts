import { z } from 'zod';
import { isValidDateString, TIME_PATTERN } from '../utils/schedule';
import { isValidMoney, normalizeMoney } from '../utils/money';
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../utils/password';

/** Treat null, undefined and blank optional inputs as undefined. */
export const emptyToUndefined = (value: unknown): unknown => {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return value;
};

export const optionalSearch = z.preprocess(emptyToUndefined, z.string().trim().max(120).optional());

export const requiredName = z.string().trim().min(2, 'Must be at least 2 characters.').max(120, 'Must be at most 120 characters.');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.')
  .max(160, 'Email is too long.');

export const optionalEmail = z.preprocess(
  emptyToUndefined,
  z.string().trim().toLowerCase().email('Enter a valid email address.').max(160).optional(),
);

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s\-()]{6,24}$/, 'Enter a valid phone number (7–25 digits, spaces, +, - or parentheses).');

export const optionalPhone = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .regex(/^[+\d][\d\s\-()]{6,24}$/, 'Enter a valid phone number.')
    .optional(),
);

export const mfaCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.');

export const optionalMfaCodeSchema = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  return typeof value === 'string' ? value.trim() : value;
}, mfaCodeSchema.optional());

export const passwordSchema = z
  .string()
  .min(8, PASSWORD_POLICY_MESSAGE)
  .max(72, PASSWORD_POLICY_MESSAGE)
  .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE);

export const moneySchema = z
  .union([z.string(), z.number()])
  .refine((value) => isValidMoney(value), {
    message: 'Enter a non-negative amount with at most two decimal places.',
  })
  .transform((value) => normalizeMoney(value));

export const dateOnlySchema = z
  .string()
  .trim()
  .refine(isValidDateString, { message: 'Enter a valid date in YYYY-MM-DD format.' });

export const timeSchema = z
  .string()
  .trim()
  .regex(TIME_PATTERN, 'Enter a valid 24-hour time (HH:mm).');

export const optionalDateQuery = z.preprocess(
  emptyToUndefined,
  z.string().trim().refine(isValidDateString, { message: 'Enter a valid date in YYYY-MM-DD format.' }).optional(),
);

export const booleanQuery = z.preprocess((value) => {
  if (value === 'true' || value === true || value === '1') return true;
  if (value === 'false' || value === false || value === '0') return false;
  return value;
}, z.boolean().optional());

export const sortOrderSchema = z.preprocess(emptyToUndefined, z.enum(['asc', 'desc']).default('desc'));

/** Build a pagination + sorting query schema. Unknown query keys are stripped. */
export function paginationQuerySchema(maxLimit = 100, defaultLimit = 10) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
    sortBy: z.preprocess(emptyToUndefined, z.string().trim().max(40).optional()),
    sortOrder: sortOrderSchema,
  });
}

export const idNameSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(12)
    .regex(/^[A-Z0-9-]+$/, 'Code may contain uppercase letters, numbers and hyphens only.'),
});

export const nullableTrimmed = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max).optional().nullable());

/**
 * Optional clinical note: omitted stays undefined (preserve existing note on
 * update), while explicit blank or null clears it to null.
 */
export const optionalClinicalNote = (max: number) =>
  z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }
    return value;
  }, z.string().max(max).nullable().optional());

/** Query schema for date-range endpoints. */
export const dateRangeQuerySchema = z
  .object({
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });
