import express from 'express';
import request from 'supertest';
import {
  isStrongProductionSecret,
  parseBooleanSetting,
  parseMfaEncryptionKey,
  parseRequiredRoles,
  validateApiHost,
  validateAppUrl,
  validateClientOrigins,
  validateSmtpEnvironment,
} from '../../src/config/env';
import { createRateLimiter } from '../../src/middleware/rateLimiters';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  recoveryCodeHash,
} from '../../src/utils/crypto';
import { buildTotpUri, createTotpSecret, generateTotpCode, verifyTotpCode } from '../../src/utils/totp';
import { validateAdminInput } from '../../src/scripts/createAdmin';
import { sanitizeErrorForLog, sanitizeLogText } from '../../src/utils/logSanitizer';
import { logger } from '../../src/utils/logger';
import fs from 'node:fs';
import path from 'node:path';

describe('Production configuration validation helpers', () => {
  test('boolean settings reject non-boolean security toggles', () => {
    expect(parseBooleanSetting('true', 'FLAG', false)).toBe(true);
    expect(parseBooleanSetting('0', 'FLAG', true)).toBe(false);
    expect(parseBooleanSetting('', 'FLAG', true)).toBe(true);
    expect(() => parseBooleanSetting('yes', 'FLAG', false)).toThrow(/true or false/);
  });

  test('MFA required-role parsing always includes administrators in production', () => {
    expect(parseRequiredRoles('', false)).toEqual([]);
    expect(parseRequiredRoles('staff,doctor', false)).toEqual(['staff', 'doctor']);
    expect(parseRequiredRoles('', true)).toEqual(['admin']);
    expect(parseRequiredRoles('staff', true)).toEqual(['admin', 'staff']);
    expect(() => parseRequiredRoles('owner', false)).toThrow(/admin, staff and doctor/);
  });

  test('MFA encryption keys must be exactly 32 high-entropy bytes and reject placeholders/weak keys', () => {
    const hex = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
    expect(parseMfaEncryptionKey(hex)?.length).toBe(32);
    expect(parseMfaEncryptionKey(Buffer.from(hex, 'hex').toString('base64'))?.length).toBe(32);
    expect(() => parseMfaEncryptionKey('short')).toThrow(/32 random bytes/);
    expect(() => parseMfaEncryptionKey('replace-with-a-long-random-mfa-secret')).toThrow(/placeholder/);
    expect(() => parseMfaEncryptionKey('0'.repeat(64))).toThrow(/too weak/);
    expect(() => parseMfaEncryptionKey('a'.repeat(64))).toThrow(/too weak/);
    expect(() => parseMfaEncryptionKey('0123456789abcdef'.repeat(4))).toThrow(/too weak/);
    expect(parseMfaEncryptionKey('')).toBeNull();
  });

  test('administrator provisioning validation enforces strong passwords and confirmation', () => {
    expect(validateAdminInput('  Hospital IT Lead  ', 'Lead@Hospital.ORG', 'Str0ng!Passw0rd', 'Str0ng!Passw0rd')).toEqual({
      fullName: 'Hospital IT Lead',
      email: 'lead@hospital.org',
      password: 'Str0ng!Passw0rd',
    });
    expect(() => validateAdminInput('A', 'lead@hospital.org', 'Str0ng!Passw0rd', 'Str0ng!Passw0rd')).toThrow(/2–120/);
    expect(() => validateAdminInput('Lead', 'not-an-email', 'Str0ng!Passw0rd', 'Str0ng!Passw0rd')).toThrow(/valid email/);
    expect(() => validateAdminInput('Lead', 'lead@hospital.org', 'weak', 'weak')).toThrow(/Password must be/);
    expect(() => validateAdminInput('Lead', 'lead@hospital.org', 'Str0ng!Passw0rd', 'Different!123')).toThrow(/confirmation/);
  });
});

describe('MFA cryptography and TOTP helpers', () => {
  test('TOTP secrets encrypt/decrypt with AES-256-GCM and detect tampering', () => {
    const secret = createTotpSecret();
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.startsWith('v1.')).toBe(true);
    expect(decryptSecret(encrypted)).toBe(secret);
    const parts = encrypted.split('.');
    parts[3] = `${parts[3].slice(0, -2)}AA`;
    expect(() => decryptSecret(parts.join('.'))).toThrow();
  });

  test('recovery codes are high-entropy, formatted and hashed after normalization', () => {
    const codes = generateRecoveryCodes(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(normalizeRecoveryCode(codes[0].toLowerCase())).toBe(codes[0].replace(/-/g, ''));
    expect(recoveryCodeHash(codes[0])).toHaveLength(64);
    expect(recoveryCodeHash(codes[0])).toBe(recoveryCodeHash(codes[0].replace(/-/g, ' ').toLowerCase()));
    expect(recoveryCodeHash(codes[0])).not.toContain(codes[0]);
  });

  test('TOTP verification accepts valid codes, rejects wrong codes and blocks replay', () => {
    const secret = createTotpSecret();
    expect(buildTotpUri('staff@medora.health', secret)).toMatch(/^otpauth:\/\/totp\/.*secret=/);
    const now = Math.floor(Date.now() / 1000);
    const current = generateTotpCode(secret, now);
    const first = verifyTotpCode(secret, current);
    expect(first.valid).toBe(true);
    expect(first.timeStep).toEqual(expect.any(Number));
    expect(verifyTotpCode(secret, '000000').valid).toBe(false);
    expect(verifyTotpCode(secret, current, first.timeStep).valid).toBe(false);
    const next = verifyTotpCode(secret, generateTotpCode(secret, now + 30), first.timeStep);
    expect(next.valid).toBe(true);
    expect(next.timeStep).toBeGreaterThan(first.timeStep as number);
    expect(verifyTotpCode(secret, '12345').valid).toBe(false);
  });

  test('real rate limiter factory enforces limits with the standard error envelope', async () => {
    const app = express();
    app.get(
      '/limited',
      createRateLimiter({ windowMs: 60_000, limit: 2, message: 'Too many test requests.', enabled: true }),
      (_req, res) => res.json({ ok: true }),
    );
    expect((await request(app).get('/limited')).status).toBe(200);
    expect((await request(app).get('/limited')).status).toBe(200);
    const blocked = await request(app).get('/limited');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many test requests.' } });
    expect(blocked.headers['ratelimit']).toBeDefined();
  });
});

describe('Production URL, secret, SMTP and bind-address validation', () => {
  test('production JWT secret validation rejects repeated/weak patterns', () => {
    expect(isStrongProductionSecret('a'.repeat(64))).toBe(false);
    expect(isStrongProductionSecret('0123456789abcdef'.repeat(3))).toBe(false);
    expect(isStrongProductionSecret('replace-with-a-long-random-secret-value-1234')).toBe(false);
    expect(isStrongProductionSecret('short')).toBe(false);
    expect(isStrongProductionSecret('9f2c1b8e7d6a5f4c3b2a1908f7e6d5c4b3a291807f6e5d4c3b2a1908f7e6d5c4')).toBe(true);
  });

  test('application and client origins are strictly validated for production', () => {
    expect(validateAppUrl('https://hms.example.org/', true)).toBe('https://hms.example.org');
    expect(validateAppUrl('http://localhost:5173', false)).toBe('http://localhost:5173');
    expect(validateClientOrigins('https://hms.example.org/', true)).toEqual(['https://hms.example.org']);
    expect(validateClientOrigins('http://localhost:5173', false)).toEqual(['http://localhost:5173']);
    for (const bad of [
      'http://hms.example.org',
      'https://user:pass@hms.example.org',
      'https://hms.example.org/app',
      'https://hms.example.org/?next=x',
      'https://hms.example.org/#frag',
    ]) {
      expect(() => validateAppUrl(bad, true)).toThrow();
    }
    expect(() => validateClientOrigins('*', true)).toThrow(/wildcard/);
    expect(() => validateClientOrigins('http://hms.example.org', true)).toThrow(/https/);
    expect(() => validateClientOrigins('https://hms.example.org/path', true)).toThrow(/without a path/);
    expect(() => validateClientOrigins('https://user:pass@hms.example.org', true)).toThrow(/credentials/);
    expect(() => validateClientOrigins('https://hms.example.org/?x=1', true)).toThrow(/query/);
  });

  test('SMTP configuration is optional when completely unset and fails closed when partial/invalid', () => {
    expect(validateSmtpEnvironment({})).toEqual({ host: '', from: '' });
    expect(validateSmtpEnvironment({ SMTP_HOST: 'smtp.example.org', SMTP_FROM: 'no-reply@example.org', SMTP_PORT: '587', SMTP_SECURE: 'false' })).toEqual({
      host: 'smtp.example.org',
      from: 'no-reply@example.org',
    });
    expect(() => validateSmtpEnvironment({ SMTP_HOST: 'smtp.example.org' })).toThrow(/SMTP_HOST and SMTP_FROM are required/);
    expect(() => validateSmtpEnvironment({ SMTP_FROM: 'no-reply@example.org' })).toThrow(/SMTP_HOST and SMTP_FROM are required/);
    expect(() => validateSmtpEnvironment({ SMTP_USER: 'user@example.org' })).toThrow(/SMTP_HOST and SMTP_FROM are required/);
    expect(() => validateSmtpEnvironment({ SMTP_HOST: 'smtp.example.org', SMTP_FROM: 'x@y.z', SMTP_PORT: 'not-a-port' })).toThrow(/SMTP_PORT/);
    expect(() => validateSmtpEnvironment({ SMTP_HOST: 'smtp.example.org', SMTP_FROM: 'x@y.z', SMTP_SECURE: 'maybe' })).toThrow(/true or false/);
  });

  test('API bind address defaults safely and rejects public/all-interface production binds', () => {
    expect(validateApiHost('127.0.0.1', true)).toBe('127.0.0.1');
    expect(validateApiHost('::1', true)).toBe('::1');
    expect(validateApiHost('10.20.30.40', true)).toBe('10.20.30.40');
    expect(validateApiHost('172.18.0.5', true)).toBe('172.18.0.5');
    expect(validateApiHost('192.168.1.5', true)).toBe('192.168.1.5');
    expect(validateApiHost('medora-api', true)).toBe('medora-api');
    expect(validateApiHost('0.0.0.0', false)).toBe('0.0.0.0');
    expect(() => validateApiHost('0.0.0.0', true)).toThrow(/loopback or a private interface/);
    expect(() => validateApiHost('::', true)).toThrow(/loopback or a private interface/);
    expect(() => validateApiHost('8.8.8.8', true)).toThrow(/loopback.*private interface/);
    expect(() => validateApiHost('https://api.example.org', true)).toThrow(/without scheme or path/);
  });
});

describe('Sensitive log sanitization', () => {
  test('log text and error metadata redact tokens, URLs, credentials and emails', () => {
    const rawToken = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4';
    const sanitized = sanitizeLogText(`SMTP failure https://hms.example.org/reset#token=${rawToken} password=Secret123! user@example.org Bearer ${rawToken}`);
    expect(sanitized).not.toContain(rawToken);
    expect(sanitized).not.toContain('Secret123!');
    expect(sanitized).not.toContain('user@example.org');
    expect(sanitized).not.toContain('hms.example.org');
    const error = sanitizeErrorForLog(new Error(`auth failed token=${rawToken} password=Secret123!`));
    expect(error.message).not.toContain(rawToken);
    expect(error.message).not.toContain('Secret123!');
  });

  test('structured logger redacts sensitive keys and raw values written to output', () => {
    const chunks: string[] = [];
    const original = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      logger.error('auth.test.failure', {
        password: 'PlainSecret123!',
        accessToken: 'eyJhbGciOiJIUzI1NiJ9.payload.signature',
        token: 'raw-token-value-1234567890',
        authorization: 'Bearer abcdefghijklmnopqrstuvwxyz',
        cookie: 'medora_refresh=secret-cookie',
        error: new Error('SMTP provider rejected password=PlainSecret123! token=abc123def456ghi789jk'),
      });
    } finally {
      process.stderr.write = original;
    }
    const output = chunks.join('');
    expect(output).toContain('auth.test.failure');
    expect(output).not.toContain('PlainSecret123!');
    expect(output).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(output).not.toContain('raw-token-value-1234567890');
    expect(output).not.toContain('secret-cookie');
    expect(output).not.toContain('abc123def456ghi789jk');
  });

  test('Nginx template uses sanitized access-log format without query strings or auth headers', () => {
    const nginx = fs.readFileSync(path.resolve(__dirname, '../../../deploy/nginx/medora-hms.conf.example'), 'utf8');
    const logFormatLine = nginx.split('\n').find((line) => line.trim().startsWith('log_format ')) ?? '';
    expect(logFormatLine).toContain('$uri');
    expect(logFormatLine).not.toContain('$request_uri');
    expect(logFormatLine).not.toContain('$args');
    expect(logFormatLine).not.toContain('$http_authorization');
    expect(logFormatLine).not.toContain('$http_cookie');
    expect(logFormatLine).not.toContain('$http_referer');
    expect(nginx).toMatch(/access_log .* medora_sanitized;/);
    expect(nginx).toContain('server_tokens off;');
  });
});
