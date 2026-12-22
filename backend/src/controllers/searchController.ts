import { Request, Response } from 'express';
import { z } from 'zod';
import { globalSearch } from '../repositories/searchRepository';
import { sendSuccess } from '../utils/http';

const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Enter a search term.').max(80, 'Search term is too long.'),
});

export async function search(req: Request, res: Response): Promise<void> {
  const { q } = searchQuerySchema.parse(req.query);
  const results = await globalSearch(q, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  const total = results.patients.length + results.doctors.length + results.invoices.length + results.cabins.length;
  sendSuccess(res, results, { query: q, total });
}
