import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';
import { validationDetails } from '../utils/http';
import { logger } from '../utils/logger';

interface MysqlError extends Error {
  code?: string;
  errno?: number;
  sqlMessage?: string;
  type?: string;
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: env.isProduction ? 'The requested API endpoint was not found.' : `No API route matches ${req.method} ${req.originalUrl}.`,
    },
  });
}

/**
 * Central error serialiser. Known operational errors keep their status/code;
 * unexpected errors are logged server-side and returned as a generic 500 so
 * implementation details and SQL are never leaked to clients.
 */
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted fields.',
        details: validationDetails(error.issues),
      },
    });
    return;
  }

  const mysqlError = error as MysqlError;

  // Malformed JSON body from express.json()
  if (mysqlError?.type === 'entity.parse.failed') {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
    });
    return;
  }
  if (mysqlError?.type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
    });
    return;
  }

  // MySQL integrity errors mapped to safe client responses
  if (mysqlError?.code === 'ER_DUP_ENTRY') {
    res.status(409).json({
      success: false,
      error: { code: 'DUPLICATE_RESOURCE', message: 'A record with these unique details already exists.' },
    });
    return;
  }
  if (mysqlError?.code === 'ER_ROW_IS_REFERENCED_2' || mysqlError?.code === 'ER_ROW_IS_REFERENCED') {
    res.status(409).json({
      success: false,
      error: { code: 'RECORD_IN_USE', message: 'This record is referenced by other hospital records and cannot be removed.' },
    });
    return;
  }
  if (mysqlError?.code === 'ER_NO_REFERENCED_ROW_2' || mysqlError?.code === 'ER_NO_REFERENCED_ROW') {
    res.status(409).json({
      success: false,
      error: { code: 'RELATED_RECORD_MISSING', message: 'A referenced record does not exist or can no longer be changed.' },
    });
    return;
  }
  if (mysqlError?.code === 'ER_LOCK_DEADLOCK' || mysqlError?.code === 'ER_LOCK_WAIT_TIMEOUT') {
    res.status(409).json({
      success: false,
      error: { code: 'CONCURRENT_UPDATE', message: 'The record was updated by another request. Please refresh and try again.' },
    });
    return;
  }

  // Anything else is unexpected: log the full error server-side, return a safe 500.
  logger.error('http.unhandled_error', {
    method: req.method,
    path: req.originalUrl.split('?')[0],
    error: error instanceof Error ? error : new Error('Unknown server error'),
  });
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again later.',
    },
  });
}
