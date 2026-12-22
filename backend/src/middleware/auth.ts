import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError';
import { verifyAccessToken } from '../utils/jwt';
import { findUserById } from '../repositories/userRepository';
import { isTokenRevoked } from '../repositories/tokenRepository';
import { UserRole } from '../types/auth';

/**
 * Verify the Bearer access token and re-check the account on every request.
 * This guarantees that blocked, rejected or deleted accounts — and tokens
 * invalidated by logout, password change or an administrator — cannot keep
 * using a previously issued JWT.
 */
export const authenticate: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
    }
    const token = header.slice(7).trim();
    if (!token) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');

    const claims = verifyAccessToken(token);
    if (claims.type !== 'access' || !claims.jti || !claims.sub) {
      throw AppError.unauthorized('Your session is invalid. Please sign in again.', 'TOKEN_INVALID');
    }
    if (await isTokenRevoked(claims.jti)) {
      throw AppError.unauthorized('This session has been signed out. Please sign in again.', 'TOKEN_REVOKED');
    }

    const user = await findUserById(Number(claims.sub));
    if (!user) {
      throw AppError.unauthorized('This account no longer exists.', 'ACCOUNT_NOT_FOUND');
    }
    if (user.status === 'blocked') {
      throw AppError.forbidden('Your account has been blocked. Contact a system administrator.', 'ACCOUNT_BLOCKED');
    }
    if (user.status === 'pending') {
      throw AppError.forbidden('Your account is awaiting administrator approval.', 'ACCOUNT_PENDING');
    }
    if (user.status === 'rejected') {
      throw AppError.forbidden('Your registration was not approved. Contact a system administrator.', 'ACCOUNT_REJECTED');
    }
    if (user.role === 'doctor' && (!user.doctorId || !user.doctorName || Number(user.doctorArchived) === 1)) {
      throw AppError.forbidden('Your linked clinical doctor record is archived or unavailable. Contact a system administrator.', 'DOCTOR_PROFILE_UNAVAILABLE');
    }
    if (user.tokenVersion !== claims.tv) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }

    req.auth = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      // Always trust the database role, not a potentially stale token claim.
      role: user.role,
      status: user.status,
      doctorId: user.doctorId ?? null,
      tokenVersion: user.tokenVersion,
      jti: claims.jti,
      tokenExpiresAt: claims.exp ?? Math.floor(Date.now() / 1000),
    };
    next();
  } catch (error) {
    next(error);
  }
};

/** Server-side role-based access control. Must run after `authenticate`. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED'));
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(AppError.forbidden('You do not have permission to access this resource.', 'INSUFFICIENT_ROLE'));
      return;
    }
    next();
  };
}
