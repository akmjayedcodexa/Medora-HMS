import dotenv from 'dotenv';
import path from 'path';

// Load backend/.env regardless of the working directory used to start the process.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}. Copy backend/.env.example to backend/.env.`);
  }
  return value;
}

function intFromEnv(name: string, fallback: number, bounds: { min?: number; max?: number } = {}): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^-?\d+$/.test(raw.trim())) throw new Error(`Environment variable ${name} must be an integer`);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) throw new Error(`Environment variable ${name} must be an integer`);
  if (bounds.min !== undefined && parsed < bounds.min) throw new Error(`Environment variable ${name} must be >= ${bounds.min}`);
  if (bounds.max !== undefined && parsed > bounds.max) throw new Error(`Environment variable ${name} must be <= ${bounds.max}`);
  return parsed;
}

function boolFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw.toLowerCase() === 'true';
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const cookieSecure = boolFromEnv('COOKIE_SECURE', isProduction);

// In production, insecure placeholder secrets must never be accepted.
const accessSecret = required('JWT_ACCESS_SECRET');
const refreshSecret = required('JWT_REFRESH_SECRET');
const PLACEHOLDER_SECRET = /replace-with|change[-_ ]?me|example|your[-_ ]?secret/i;
if (isProduction) {
  if (accessSecret.length < 32 || refreshSecret.length < 32) {
    throw new Error('JWT secrets must be at least 32 characters in production');
  }
  if (PLACEHOLDER_SECRET.test(accessSecret) || PLACEHOLDER_SECRET.test(refreshSecret)) {
    throw new Error('JWT secrets must not use example or placeholder values in production');
  }
  if (accessSecret === refreshSecret) {
    throw new Error('JWT access and refresh secrets must be different');
  }
  if (!process.env.DB_PASSWORD) {
    throw new Error('DB_PASSWORD is required in production');
  }
  if (!cookieSecure) {
    throw new Error('COOKIE_SECURE must be true in production');
  }
}

/** TRUST_PROXY: unset/0/false = disabled; 1/true = one proxy hop; n = n hops; other = Express trust-proxy value. */
function trustProxyFromEnv(): number | boolean | string {
  const raw = (process.env.TRUST_PROXY || '').trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === 'false' || lower === '0') return false;
  if (lower === 'true') return 1;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

export const env = {
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  port: intFromEnv('PORT', 4000, { min: 1, max: 65535 }),
  trustProxy: trustProxyFromEnv(),
  clientOrigins: (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: intFromEnv('DB_PORT', 3306, { min: 1, max: 65535 }),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    name: process.env.DB_NAME || 'medora_hms',
    testName: process.env.DB_TEST_NAME || 'medora_hms_test',
  },
  jwt: {
    accessSecret,
    refreshSecret,
    accessExpiresMinutes: intFromEnv('JWT_ACCESS_EXPIRES_MINUTES', 15, { min: 1, max: 1440 }),
    refreshExpiresDays: intFromEnv('JWT_REFRESH_EXPIRES_DAYS', 7, { min: 1, max: 365 }),
    issuer: 'medora-hms-api',
    audience: 'medora-hms-web',
  },
  bcryptRounds: intFromEnv('BCRYPT_ROUNDS', 12, { min: 4, max: 15 }),
  cookieSecure,
};

export type AppEnv = typeof env;
