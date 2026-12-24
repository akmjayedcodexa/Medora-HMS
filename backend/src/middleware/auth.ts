import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError';
import {
  hasMfaAssurance,
  verifyAccessToken,
  verifyRestrictedToken,
  type AuthMethod,
  type RestrictedTokenType,
  type TokenClaims,
} from '../utils/jwt';
import { findUserById, UserRow } from '../repositories/userRepository';
import { isTokenRevoked } from '../repositories/tokenRepository';
import { findValidAuthChallenge } from '../repositories/authChallengeRepository';
import { isMfaRequiredForRole } from '../config/env';
import { UserRole } from '../types/auth';

function bearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  }
  const token = header.slice(7).trim();
  if (!token) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  return token;
}

function assertActiveAccount(user: UserRow): void {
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
}

async function resolveAuthenticatedUser(req: Request): Promise<{ claims: TokenClaims; user: UserRow }> {
  const token = bearerToken(req);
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
  // Status checks run before scope checks: blocked/rejected accounts always get
  // their specific 403 response, even when holding a password-change token.
  assertActiveAccount(user);
  if (user.tokenVersion !== claims.tv) {
    throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
  }
  return { claims, user };
}

function assignAuth(req: Request, claims: TokenClaims, user: UserRow): void {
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
    issuedAt: claims.iat ?? Math.floor(Date.now() / 1000),
    authTime: claims.authTime,
    amr: claims.amr,
    mfaAt: claims.mfaAt ?? null,
    mustChangePassword: Boolean(user.mustChangePassword),
    mfaEnabled: Boolean(user.mfaEnabled),
  };
}

/**
 * Verify the Bearer access token and re-check the account on every request.
 * Besides account status, token version and password-change scope, normal APIs
 * require the session assurance level to match the account/database MFA policy:
 * an MFA-enabled account may not use a password-only token even if tokenVersion
 * were somehow unchanged. Sessions must contain only one access token type.
 */
export const authenticate: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const { claims, user } = await resolveAuthenticatedUser(req);
    if (claims.scope === 'password_change' || Boolean(user.mustChangePassword)) {
      throw AppError.forbidden('You must change your temporary password before accessing Medora HMS.', 'PASSWORD_CHANGE_REQUIRED');
    }
    const mfaAssurance = hasMfaAssurance(claims.amr);
    if (Boolean(user.mfaEnabled) && !mfaAssurance) {
      throw AppError.forbidden('Multi-factor authentication verification is required for this session.', 'MFA_REQUIRED');
    }
    if (isMfaRequiredForRole(user.role)) {
      if (!Boolean(user.mfaEnabled)) {
        throw AppError.forbidden('Multi-factor authentication enrollment is required for your account.', 'MFA_ENROLLMENT_REQUIRED');
      }
      if (!mfaAssurance) {
        throw AppError.forbidden('Multi-factor authentication verification is required for this session.', 'MFA_REQUIRED');
      }
    }
    assignAuth(req, claims, user);
    next();
  } catch (error) {
    next(error);
  }
};

/** Accepts only the narrowly scoped password-change token issued after temporary-password login. */
export const authenticatePasswordChange: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const { claims, user } = await resolveAuthenticatedUser(req);
    if (claims.scope !== 'password_change' || !Boolean(user.mustChangePassword)) {
      throw AppError.unauthorized('This password-change session is no longer valid. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
    }
    assignAuth(req, claims, user);
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Verify a short-lived restricted MFA challenge token and ensure its
 * server-side jti is still unused, unexpired and below the attempt limit.
 */
export function authenticateRestricted(expectedType: RestrictedTokenType): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = bearerToken(req);
      const claims = verifyRestrictedToken(token, expectedType);
      if (claims.type !== expectedType || !claims.jti || !claims.sub) {
        throw AppError.unauthorized('This security verification is invalid. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      if (await isTokenRevoked(claims.jti)) {
        throw AppError.unauthorized('This security verification has already been used. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      const user = await findUserById(Number(claims.sub));
      if (!user) throw AppError.unauthorized('This account no longer exists.', 'ACCOUNT_NOT_FOUND');
      assertActiveAccount(user);
      if (user.tokenVersion !== claims.tv) {
        throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
      }
      const challenge = await findValidAuthChallenge(claims.jti, user.id, expectedType);
      if (!challenge) {
        throw AppError.unauthorized('This security verification has expired or was already used. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      if (expectedType === 'mfa_login' && !Boolean(user.mfaEnabled)) {
        throw AppError.unauthorized('This MFA challenge is no longer valid. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      if (expectedType === 'mfa_enrollment' && Boolean(user.mfaEnabled)) {
        throw AppError.conflict('Multi-factor authentication is already enabled on this account.', 'MFA_ALREADY_ENABLED');
      }
      req.restricted = {
        tokenType: expectedType,
        userId: user.id,
        jti: claims.jti,
        tokenVersion: user.tokenVersion,
        issuedAt: claims.iat ?? Math.floor(Date.now() / 1000),
        authTime: claims.authTime,
        amr: claims.amr as AuthMethod[],
        role: user.role,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Require actual recent primary/re-authentication (not JWT issuance time).
 * A refresh-rotated token carries the original authTime, so refresh cannot
 * satisfy this requirement.
 */
export function requireRecentAuth(maxAgeSeconds = 600): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED'));
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(req.auth.authTime) || req.auth.authTime <= 0 || req.auth.authTime > now + 60 || now - req.auth.authTime > maxAgeSeconds) {
      next(AppError.forbidden('Please sign in again to confirm this security-sensitive change.', 'REAUTH_REQUIRED'));
      return;
    }
    next();
  };
}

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
