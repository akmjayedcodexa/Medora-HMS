import crypto from 'crypto';
import { todayISO } from './schedule';

/**
 * Generate a human-readable, collision-resistant business identifier, e.g.
 * PT-20261221-A3F9C2D1. Uses cryptographically strong random bytes.
 */
export function generateBusinessCode(prefix: string, randomBytes = 4): string {
  const datePart = todayISO().replace(/-/g, '');
  const randomPart = crypto.randomBytes(randomBytes).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
}

export function generateTokenId(): string {
  return crypto.randomUUID();
}

/** Generate a temporary password (used by admin account creation when omitted). */
export function generateTemporaryPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;
  const pick = (set: string) => set[crypto.randomInt(0, set.length)];
  const chars = [pick(upper), pick(lower), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) chars.push(pick(all));
  // Fisher-Yates shuffle with cryptographically strong indices
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
