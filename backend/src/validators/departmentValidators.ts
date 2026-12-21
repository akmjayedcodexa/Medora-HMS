import { z } from 'zod';
import { nullableTrimmed, optionalPhone, optionalSearch } from './common';

export const departmentBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Department name must be at least 2 characters.').max(100),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Code must be at least 2 characters.')
      .max(12, 'Code must be at most 12 characters.')
      .regex(/^[A-Z0-9-]+$/, 'Use uppercase letters, numbers and hyphens only.'),
    description: nullableTrimmed(500),
    location: nullableTrimmed(120),
    phone: optionalPhone,
  })
  .strict();

export const listDepartmentsQuerySchema = z.object({
  search: optionalSearch,
});

export type DepartmentBodyInput = z.infer<typeof departmentBodySchema>;
