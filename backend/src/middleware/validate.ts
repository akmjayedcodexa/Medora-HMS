import { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError';
import { validationDetails } from '../utils/http';

/** Validate and replace req.body using a Zod schema. Failures return 422. */
export function validateBody(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(AppError.unprocessable('Please correct the highlighted fields.', validationDetails(result.error.issues)));
      return;
    }
    req.body = result.data;
    next();
  };
}

/** Validate and replace req.query using a Zod schema (coercing numbers/booleans). */
export function validateQuery(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(AppError.unprocessable('Some query parameters are invalid.', validationDetails(result.error.issues)));
      return;
    }
    // Express 4 exposes a mutable query object; overwrite it with parsed values.
    Object.defineProperty(req, 'query', { value: result.data, writable: true, configurable: true, enumerable: true });
    next();
  };
}

/** Parse a positive integer route parameter or throw a 400 error. */
export function parseIdParam(req: Request, name = 'id'): number {
  const raw = req.params[name];
  const value = Number(raw);
  if (!/^\d+$/.test(String(raw)) || !Number.isSafeInteger(value) || value <= 0) {
    throw AppError.badRequest(`Invalid ${name} parameter.`, 'INVALID_IDENTIFIER');
  }
  return value;
}
