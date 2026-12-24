import { AuthUser, UserRole } from './auth';
import type { AuthMethod, RestrictedTokenType } from '../utils/jwt';

export interface RestrictedAuthContext {
  tokenType: RestrictedTokenType;
  userId: number;
  jti: string;
  tokenVersion: number;
  issuedAt: number;
  authTime: number;
  amr: AuthMethod[];
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
      restricted?: RestrictedAuthContext;
    }
  }
}

export {};
