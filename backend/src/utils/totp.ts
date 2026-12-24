import { generateSecret, generateSync, generateURI, verifySync } from 'otplib';
import { env } from '../config/env';

export const TOTP_PERIOD_SECONDS = 30;

/** Generate a base32 TOTP secret compatible with standard authenticator apps. */
export function createTotpSecret(): string {
  return generateSecret({ length: 20 });
}

export function buildTotpUri(accountLabel: string, secret: string): string {
  return generateURI({
    issuer: env.mfa.issuer,
    label: accountLabel,
    secret,
    algorithm: 'sha1',
    digits: 6,
    period: TOTP_PERIOD_SECONDS,
  });
}

export function generateTotpCode(secret: string, epochSeconds?: number): string {
  return generateSync({ secret, epoch: epochSeconds, period: TOTP_PERIOD_SECONDS });
}

export interface TotpVerification {
  valid: boolean;
  timeStep?: number;
}

/**
 * Verify a six-digit TOTP code with a ±1 step clock-drift window. When
 * `afterTimeStep` is supplied, otplib rejects any code at or below that step
 * so a previously accepted code cannot be replayed.
 */
export function verifyTotpCode(secret: string, token: string, afterTimeStep?: number | null): TotpVerification {
  const normalized = token.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return { valid: false };
  const result = verifySync({
    secret,
    token: normalized,
    algorithm: 'sha1',
    digits: 6,
    period: TOTP_PERIOD_SECONDS,
    epochTolerance: TOTP_PERIOD_SECONDS,
    ...(afterTimeStep !== undefined && afterTimeStep !== null ? { afterTimeStep } : {}),
  });
  if (!result.valid) return { valid: false };
  if (!('timeStep' in result) || typeof result.timeStep !== 'number') return { valid: false };
  return { valid: true, timeStep: result.timeStep };
}
