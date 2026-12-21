import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

/**
 * Defence-in-depth for cookie-authenticated endpoints (refresh, logout):
 *  - refresh cookie is HttpOnly + SameSite=Strict and scoped to /api/auth
 *  - Origin (when sent by the browser) must be in the CORS allowlist
 *  - a custom header must be present, which cross-site HTML forms cannot set
 *    and cross-origin scripts cannot add without passing the CORS preflight.
 */
export function requireTrustedClient(req: Request, _res: Response, next: NextFunction): void {
  try {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'medora-web') {
      throw new AppError(403, 'CSRF_REJECTED', 'Request rejected by client verification.');
    }
    const origin = req.headers.origin;
    if (origin && !env.clientOrigins.includes(origin)) {
      throw new AppError(403, 'CSRF_REJECTED', 'Request origin is not allowed.');
    }
    next();
  } catch (error) {
    next(error);
  }
}
