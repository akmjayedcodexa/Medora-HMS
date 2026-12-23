import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError, ErrorDetail } from './AppError';

/** Wraps async route handlers so rejected promises reach the error middleware. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

/** Consistent success envelope: { success: true, data, meta? }. */
export function sendSuccess<T>(res: Response, data: T, meta?: Record<string, unknown>, status = 200): Response {
  const payload: Record<string, unknown> = { success: true, data };
  if (meta) payload.meta = meta;
  return res.status(status).json(payload);
}

export function sendCreated<T>(res: Response, data: T, meta?: Record<string, unknown>): Response {
  return sendSuccess(res, data, meta, 201);
}

export function sendNoContent(res: Response): Response {
  return res.status(204).send();
}

export interface PaginationMeta extends Record<string, unknown> {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function buildPageMeta(total: number, page: number, limit: number, extra: Record<string, unknown> = {}): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    ...extra,
  };
}

export interface PaginationInput {
  page: number;
  limit: number;
  offset: number;
}

export function paginationFrom(page: number, limit: number): PaginationInput {
  return { page, limit, offset: (page - 1) * limit };
}

export function assertFound<T>(value: T | null | undefined, resource: string): T {
  if (value === null || value === undefined) throw AppError.notFound(resource);
  return value;
}

/** Escape LIKE wildcards so a user's search text is matched literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function validationDetails(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ErrorDetail[] {
  return issues.map((issue) => ({
    field:
      issue.path
        .map((part) => (typeof part === 'symbol' ? (part.description ?? '') : String(part)))
        .join('.') || undefined,
    message: issue.message,
  }));
}
