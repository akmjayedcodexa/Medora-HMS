import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from './AppError';
import { UserRole } from '../types/auth';

export type TokenType = 'access' | 'refresh';
export type RestrictedTokenType = 'password_change' | 'mfa_login' | 'mfa_enrollment';
export type AuthMethod = 'password' | 'mfa' | 'recovery_code';

const VALID_AUTH_METHODS: AuthMethod[] = ['password', 'mfa', 'recovery_code'];

export interface SessionSecurityContext {
  /** Epoch seconds of the last real primary/re-authentication event — never token refresh time. */
  authTime: number;
  amr: AuthMethod[];
  /** Epoch seconds of the last successful MFA verification in this session, if any. */
  mfaAt?: number | null;
}

export interface TokenClaims extends JwtPayload {
  sub: string;
  role: UserRole;
  type: TokenType | RestrictedTokenType;
  jti: string;
  tv: number;
  scope?: 'password_change';
  authTime: number;
  amr: AuthMethod[];
  mfaAt?: number;
}

export interface SignedToken {
  token: string;
  jti: string;
  expiresAt: Date;
  expiresInSeconds: number;
}

interface TokenSubject {
  id: number;
  role: UserRole;
  tokenVersion: number;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** Validate token-carried authentication assurance metadata. */
export function normalizeSecurityContext(security?: SessionSecurityContext | null): SessionSecurityContext {
  const now = nowSeconds();
  if (!security) return { authTime: now, amr: ['password'], mfaAt: null };
  const authTime = Number(security.authTime);
  if (!Number.isFinite(authTime) || authTime <= 0 || authTime > now + 60) {
    throw new Error('Invalid token authentication time');
  }
  const amr = Array.from(new Set(security.amr ?? []));
  if (amr.length === 0 || amr.some((method) => !VALID_AUTH_METHODS.includes(method))) {
    throw new Error('Invalid token authentication methods');
  }
  let mfaAt: number | null = null;
  if (security.mfaAt !== undefined && security.mfaAt !== null) {
    const parsed = Number(security.mfaAt);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > now + 60) {
      throw new Error('Invalid token MFA verification time');
    }
    mfaAt = parsed;
  }
  const hasMfa = amr.includes('mfa') || amr.includes('recovery_code');
  if (hasMfa && mfaAt === null) mfaAt = authTime;
  return { authTime: Math.floor(authTime), amr, mfaAt };
}

export function hasMfaAssurance(amr: readonly AuthMethod[] | undefined | null): boolean {
  return Boolean(amr && (amr.includes('mfa') || amr.includes('recovery_code')));
}

function signToken(
  subject: TokenSubject,
  type: TokenType | RestrictedTokenType,
  jti: string,
  secret: string,
  expiresInSeconds: number,
  options: { scope?: 'password_change'; security?: SessionSecurityContext } = {},
): SignedToken {
  const security = normalizeSecurityContext(options.security);
  const signOptions: SignOptions = {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
    jwtid: jti,
    subject: String(subject.id),
  };
  const payload: Record<string, unknown> = {
    role: subject.role,
    type,
    tv: subject.tokenVersion,
    authTime: security.authTime,
    amr: security.amr,
    ...(security.mfaAt ? { mfaAt: security.mfaAt } : {}),
    ...(options.scope ? { scope: options.scope } : {}),
  };
  const token = jwt.sign(payload, secret, signOptions);
  const decoded = jwt.decode(token) as JwtPayload;
  return {
    token,
    jti,
    expiresAt: new Date((decoded.exp ?? 0) * 1000),
    expiresInSeconds,
  };
}

export function signAccessToken(
  subject: TokenSubject,
  jti: string,
  options: { scope?: 'password_change'; expiresInSeconds?: number; security?: SessionSecurityContext } = {},
): SignedToken {
  return signToken(
    subject,
    'access',
    jti,
    env.jwt.accessSecret,
    options.expiresInSeconds ?? env.jwt.accessExpiresMinutes * 60,
    { scope: options.scope, security: options.security },
  );
}

export function signRefreshToken(subject: TokenSubject, jti: string, security?: SessionSecurityContext): SignedToken {
  return signToken(
    subject,
    'refresh',
    jti,
    env.jwt.refreshSecret,
    env.jwt.refreshExpiresDays * 24 * 60 * 60,
    { security },
  );
}

/** Short-lived narrowly scoped token that cannot authenticate normal APIs. */
export function signRestrictedToken(
  type: RestrictedTokenType,
  subject: TokenSubject,
  jti: string,
  expiresInSeconds: number,
  security?: SessionSecurityContext,
): SignedToken {
  return signToken(subject, type, jti, env.jwt.accessSecret, expiresInSeconds, { security });
}

function parseSecurityClaims(payload: JwtPayload): TokenClaims {
  if (!payload || typeof payload !== 'object') throw new Error('Invalid token payload');
  const claims = payload as Partial<TokenClaims>;
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Missing subject');
  if (!claims.jti || typeof claims.jti !== 'string') throw new Error('Missing jti');
  if (!claims.role || !['admin', 'staff', 'doctor'].includes(claims.role)) throw new Error('Invalid role');
  if (!claims.type) throw new Error('Missing token type');
  if (!Number.isInteger(claims.tv) || (claims.tv as number) < 0) throw new Error('Invalid token version');
  const now = nowSeconds();
  if (!Number.isFinite(claims.authTime) || (claims.authTime as number) <= 0 || (claims.authTime as number) > now + 300) {
    throw new Error('Invalid authentication time');
  }
  if (!Array.isArray(claims.amr) || claims.amr.length === 0 || claims.amr.some((method) => !VALID_AUTH_METHODS.includes(method as AuthMethod))) {
    throw new Error('Invalid authentication methods');
  }
  if (claims.mfaAt !== undefined) {
    if (!Number.isFinite(claims.mfaAt) || claims.mfaAt <= 0 || claims.mfaAt > now + 300) throw new Error('Invalid MFA time');
  }
  return claims as TokenClaims;
}

function verifyCommon(token: string, secret: string): JwtPayload {
  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
  }) as JwtPayload;
}

export function verifyAccessToken(token: string): TokenClaims {
  try {
    const payload = verifyCommon(token, env.jwt.accessSecret);
    if (payload.type !== 'access') throw new Error('Wrong token type');
    return parseSecurityClaims(payload);
  } catch {
    throw AppError.unauthorized('Your session has expired or is invalid. Please sign in again.', 'TOKEN_INVALID');
  }
}

export function verifyRefreshToken(token: string): TokenClaims {
  try {
    const payload = verifyCommon(token, env.jwt.refreshSecret);
    if (payload.type !== 'refresh') throw new Error('Wrong token type');
    return parseSecurityClaims(payload);
  } catch {
    throw AppError.unauthorized('Your session has expired. Please sign in again.', 'REFRESH_TOKEN_INVALID');
  }
}

export function verifyRestrictedToken(token: string, expectedType: RestrictedTokenType): TokenClaims {
  try {
    const payload = verifyCommon(token, env.jwt.accessSecret);
    if (payload.type !== expectedType) throw new Error('Wrong token type');
    return parseSecurityClaims(payload);
  } catch {
    throw AppError.unauthorized('This security verification has expired. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
  }
}

export function claimsToExpiryDate(claims: JwtPayload): Date {
  return new Date((claims.exp ?? nowSeconds()) * 1000);
}

export function tokenIssuedAt(claims: JwtPayload): Date {
  return new Date((claims.iat ?? nowSeconds()) * 1000);
}
