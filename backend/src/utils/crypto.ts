import crypto from 'crypto';
import { env } from '../config/env';
import { AppError } from './AppError';

const SECRET_VERSION = 'v1';
const SECRET_AAD = Buffer.from('medora-hms:secret:v1', 'utf8');

/** Hash an opaque token or recovery code before storing it (never store plaintext). */
export function hashOpaqueValue(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Cryptographically random URL-safe token (default 32 bytes = 256 bits). */
export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateJti(): string {
  return crypto.randomBytes(24).toString('hex');
}

/** AES-256-GCM authenticated encryption for TOTP secrets. */
export function encryptSecret(plaintext: string): string {
  if (!env.mfa.encryptionKey) {
    throw new AppError(503, 'MFA_NOT_CONFIGURED', 'Multi-factor authentication is not configured on this server.');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', env.mfa.encryptionKey, iv);
  cipher.setAAD(SECRET_AAD);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [SECRET_VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
}

export function decryptSecret(payload: string): string {
  if (!env.mfa.encryptionKey) {
    throw new AppError(503, 'MFA_NOT_CONFIGURED', 'Multi-factor authentication is not configured on this server.');
  }
  const [version, ivRaw, tagRaw, ciphertextRaw] = payload.split('.');
  if (version !== SECRET_VERSION || !ivRaw || !tagRaw || !ciphertextRaw) {
    throw new Error('Encrypted secret payload is malformed');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', env.mfa.encryptionKey, Buffer.from(ivRaw, 'base64'));
  decipher.setAAD(SECRET_AAD);
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextRaw, 'base64')), decipher.final()]).toString('utf8');
}

export function isEncryptedSecretPayload(payload: string | null | undefined): boolean {
  if (!payload) return false;
  const parts = payload.split('.');
  return parts.length === 4 && parts[0] === SECRET_VERSION && parts.every((part) => part.length > 0);
}

/** Generate high-entropy single-use MFA recovery codes (64 bits each). */
export function generateRecoveryCodes(count = 10): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    const raw = crypto.randomBytes(8).toString('hex').toUpperCase();
    codes.add(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`);
  }
  return [...codes];
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function recoveryCodeHash(code: string): string {
  return hashOpaqueValue(normalizeRecoveryCode(code));
}

/** Constant-time string comparison for tokens/codes when lengths match. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}
