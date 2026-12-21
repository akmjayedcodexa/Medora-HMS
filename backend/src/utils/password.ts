import bcrypt from 'bcryptjs';
import { env } from '../config/env';

/** Hash a plaintext password using bcrypt with the configured cost factor. */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.bcryptRounds);
}

/** Compare a plaintext password with a stored bcrypt hash. */
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * Password policy shared by registration, account creation and password
 * changes: 8–72 characters, at least one uppercase, lowercase, number and
 * special character.
 */
export const PASSWORD_POLICY_MESSAGE =
  'Password must be 8–72 characters and include an uppercase letter, a lowercase letter, a number and a special character.';

export function isStrongPassword(password: string): boolean {
  if (password.length < 8 || password.length > 72) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
}
