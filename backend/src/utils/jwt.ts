import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from './AppError';
import { UserRole } from '../types/auth';

export type TokenType = 'access' | 'refresh';

export interface TokenClaims extends JwtPayload {
  sub: string;
  role: UserRole;
  type: TokenType;
  jti: string;
  tv: number;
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

function signToken(subject: TokenSubject, type: TokenType, jti: string, secret: string, expiresInSeconds: number): SignedToken {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
    jwtid: jti,
    subject: String(subject.id),
  };
  const token = jwt.sign({ role: subject.role, type, tv: subject.tokenVersion }, secret, options);
  const decoded = jwt.decode(token) as JwtPayload;
  return {
    token,
    jti,
    expiresAt: new Date((decoded.exp ?? 0) * 1000),
    expiresInSeconds,
  };
}

export function signAccessToken(subject: TokenSubject, jti: string): SignedToken {
  return signToken(subject, 'access', jti, env.jwt.accessSecret, env.jwt.accessExpiresMinutes * 60);
}

export function signRefreshToken(subject: TokenSubject, jti: string): SignedToken {
  return signToken(subject, 'refresh', jti, env.jwt.refreshSecret, env.jwt.refreshExpiresDays * 24 * 60 * 60);
}

export function verifyAccessToken(token: string): TokenClaims {
  try {
    return jwt.verify(token, env.jwt.accessSecret, {
      algorithms: ['HS256'],
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    }) as TokenClaims;
  } catch {
    throw AppError.unauthorized('Your session has expired or is invalid. Please sign in again.', 'TOKEN_INVALID');
  }
}

export function verifyRefreshToken(token: string): TokenClaims {
  try {
    const payload = jwt.verify(token, env.jwt.refreshSecret, {
      algorithms: ['HS256'],
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    }) as TokenClaims;
    if (payload.type !== 'refresh') throw new Error('Wrong token type');
    return payload;
  } catch {
    throw AppError.unauthorized('Your session has expired. Please sign in again.', 'REFRESH_TOKEN_INVALID');
  }
}

export function claimsToExpiryDate(claims: JwtPayload): Date {
  return new Date((claims.exp ?? Math.floor(Date.now() / 1000)) * 1000);
}
