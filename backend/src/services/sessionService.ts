import { toPublicUser, UserRow } from '../repositories/userRepository';
import { signAccessToken, signRefreshToken, type SessionSecurityContext } from '../utils/jwt';
import { generateTokenId } from '../utils/codes';

export interface AuthSession {
  user: ReturnType<typeof toPublicUser>;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export function currentSecurityContext(overrides: Partial<SessionSecurityContext> = {}): SessionSecurityContext {
  const now = Math.floor(Date.now() / 1000);
  const amr = overrides.amr ?? ['password'];
  const mfaAt = overrides.mfaAt ?? (amr.includes('mfa') || amr.includes('recovery_code') ? overrides.authTime ?? now : null);
  return { authTime: overrides.authTime ?? now, amr, mfaAt };
}

/**
 * Build tokens from an already-verified, transactionally current user snapshot.
 * `security` is preserved across refresh rotations and must never be replaced by
 * the token issuance time for refreshed sessions.
 */
export function buildSession(user: UserRow, security?: SessionSecurityContext): AuthSession {
  const context = currentSecurityContext(security);
  const subject = { id: user.id, role: user.role, tokenVersion: user.tokenVersion };
  const access = signAccessToken(subject, generateTokenId(), { security: context });
  const refresh = signRefreshToken(subject, generateTokenId(), context);
  return {
    user: toPublicUser(user),
    accessToken: access.token,
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

/** Limited access token for an account that must change its temporary password first. */
export function buildPasswordChangeAccessToken(user: UserRow, security?: SessionSecurityContext): string {
  const context = currentSecurityContext(security);
  return signAccessToken(
    { id: user.id, role: user.role, tokenVersion: user.tokenVersion },
    generateTokenId(),
    { scope: 'password_change', expiresInSeconds: 10 * 60, security: context },
  ).token;
}

export function buildPasswordChangeRefreshToken(user: UserRow, security?: SessionSecurityContext) {
  return signRefreshToken(
    { id: user.id, role: user.role, tokenVersion: user.tokenVersion },
    generateTokenId(),
    currentSecurityContext(security),
  );
}
