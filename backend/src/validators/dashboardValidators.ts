import { z } from 'zod';
import { optionalDateQuery } from './common';

export const dashboardQuerySchema = z
  .object({
    from: optionalDateQuery,
    to: optionalDateQuery,
    range: z.enum(['7d', '30d', '90d']).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '"to" must be on or after "from".' });
    }
  });

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
