import { z } from 'zod';
import { emptyToUndefined, optionalDateQuery, optionalSearch, paginationQuerySchema } from './common';

export const listActivityQuerySchema = paginationQuerySchema(100, 10)
  .extend({
    search: optionalSearch,
    action: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    resourceType: z.preprocess(emptyToUndefined, z.string().trim().max(50).optional()),
    userId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
    from: optionalDateQuery,
    to: optionalDateQuery,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
