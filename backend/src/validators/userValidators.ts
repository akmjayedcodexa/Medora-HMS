import { z } from 'zod';
import {
  emailSchema,
  emptyToUndefined,
  optionalSearch,
  paginationQuerySchema,
  passwordSchema,
  requiredName,
} from './common';

export const createUserSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
    role: z.enum(['admin', 'staff']).default('staff'),
    // Leave blank to auto-generate a strong temporary password.
    password: z.union([z.literal(''), passwordSchema]).optional(),
  })
  .strict();

export const updateUserSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
    role: z.enum(['admin', 'staff']),
  })
  .strict();

export const listUsersQuerySchema = paginationQuerySchema(100, 10).extend({
  search: optionalSearch,
  status: z.preprocess(emptyToUndefined, z.enum(['pending', 'active', 'blocked', 'rejected']).optional()),
  role: z.preprocess(emptyToUndefined, z.enum(['admin', 'staff']).optional()),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
