import dotenv from 'dotenv';
import path from 'path';
import { UserRole } from '../types/auth';

// Load backend/.env for local development/test only. Production obtains all
// configuration explicitly from the process environment / systemd EnvironmentFile,
// never implicitly from a checked-out development .env file.
const initialNodeEnv = (process.env.NODE_ENV || 'development').trim();
if (initialNodeEnv !== 'production') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

export type AppNodeEnv = 'development' | 'test' | 'production';
const VALID_NODE_ENVS: AppNodeEnv[] = ['development', 'test', 'production'];
const VALID_ROLES: UserRole[] = ['admin', 'staff', 'doctor'];
const PLACEHOLDER_SECRET = /replace-with|change[-_ ]?me|example|your[-_ ]?secret|default[-_ ]?secret|secret123|password/i;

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

/** Strict boolean parser used for security-sensitive switches in production. */
export function parseBooleanSetting(raw: string | undefined, name: string, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  throw new Error(`Environment variable ${name} must be true or false`);
}

function boolFromEnv(name: string, fallback: boolean): boolean {
  return parseBooleanSetting(process.env[name], name, fallback);
}

export function validateClientOrigins(raw: string, production: boolean): string[] {
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) throw new Error('CLIENT_URL must list at least one allowed origin');
  for (const origin of origins) {
    if (origin === '*' || origin.includes('*')) throw new Error('CLIENT_URL must not contain wildcard origins');
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CLIENT_URL contains an invalid origin: ${origin}`);
    }
    if (parsed.username || parsed.password) throw new Error('CLIENT_URL origins must not contain credentials');
    if (parsed.pathname !== '/' && parsed.pathname !== '') throw new Error('CLIENT_URL entries must be origins without a path');
    if (parsed.search || parsed.hash) throw new Error('CLIENT_URL entries must not contain query strings or fragments');
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('CLIENT_URL entries must use http or https');
    }
    if (production && parsed.protocol !== 'https:') throw new Error('CLIENT_URL must use https origins in production');
  }
  return origins.map((origin) => origin.replace(/\/$/, ''));
}

export function validateAppUrl(rawValue: string, production: boolean): string {
  const raw = rawValue.trim().replace(/\/$/, '');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('APP_URL must be a valid absolute URL');
  }
  if (parsed.username || parsed.password) throw new Error('APP_URL must not contain embedded credentials');
  if (parsed.search || parsed.hash) throw new Error('APP_URL must not contain query strings or fragments');
  if (parsed.pathname !== '/' && parsed.pathname !== '') throw new Error('APP_URL must be an origin without a sub-path');
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('APP_URL must use http or https');
  if (production && parsed.protocol !== 'https:') throw new Error('APP_URL must use https in production');
  return raw;
}

export function parseRequiredRoles(raw: string | undefined, isProduction: boolean): UserRole[] {
  const defaults = isProduction ? 'admin' : '';
  const source = raw === undefined ? defaults : raw;
  const roles = new Set<UserRole>(isProduction ? ['admin'] : []);
  for (const item of source.split(',').map((value) => value.trim().toLowerCase()).filter(Boolean)) {
    if (!VALID_ROLES.includes(item as UserRole)) {
      throw new Error('MFA_REQUIRED_ROLES may only contain admin, staff and doctor');
    }
    roles.add(item as UserRole);
  }
  return [...roles];
}

/**
 * MFA encryption key must be exactly 32 bytes encoded as 64 hex characters or
 * standard/base64url base64. Returns the raw key bytes.
 */
export function parseMfaEncryptionKey(raw: string | undefined): Buffer | null {
  if (raw === undefined || raw.trim() === '') return null;
  const value = raw.trim();
  if (PLACEHOLDER_SECRET.test(value)) throw new Error('MFA_ENCRYPTION_KEY must not use an example or placeholder value');
  let key: Buffer | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(value)) key = Buffer.from(value, 'hex');
  else if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) {
    const decoded = Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (decoded.length === 32) key = decoded;
  }
  if (!key || key.length !== 32) {
    throw new Error('MFA_ENCRYPTION_KEY must be 32 random bytes encoded as 64 hex characters or base64');
  }
  const distinctBytes = new Set(key).size;
  if (distinctBytes < 16) {
    throw new Error('MFA_ENCRYPTION_KEY is too weak (all-zero, repeated-byte or low-entropy key rejected); generate it with openssl rand -hex 32');
  }
  return key;
}

function isRepeatedPattern(value: string): boolean {
  for (let unitLength = 1; unitLength <= Math.min(16, Math.floor(value.length / 2)); unitLength += 1) {
    if (value.length % unitLength !== 0) continue;
    const unit = value.slice(0, unitLength);
    if (unit.repeat(value.length / unitLength) === value) return true;
  }
  return false;
}

export function isStrongProductionSecret(value: string): boolean {
  return value.length >= 32 && !PLACEHOLDER_SECRET.test(value) && !/^(.)\1+$/.test(value) && new Set(value).size >= 12 && !isRepeatedPattern(value);
}

function validateProductionSecret(name: string, value: string): void {
  if (value.length < 32) throw new Error(`${name} must be at least 32 characters in production`);
  if (!isStrongProductionSecret(value)) {
    throw new Error(`${name} must be a high-entropy random value in production (not a placeholder or repeated pattern)`);
  }
}

export function validateSmtpEnvironment(vars: NodeJS.ProcessEnv): { host: string; from: string } {
  const host = (vars.SMTP_HOST || '').trim();
  const from = (vars.SMTP_FROM || '').trim();
  const anyConfigured = Boolean(vars.SMTP_HOST || vars.SMTP_USER || vars.SMTP_PASS || vars.SMTP_FROM || vars.SMTP_PORT || vars.SMTP_SECURE);
  if (anyConfigured && (!host || !from)) {
    throw new Error('SMTP_HOST and SMTP_FROM are required when SMTP is configured');
  }
  if (vars.SMTP_PORT !== undefined && vars.SMTP_PORT.trim() !== '') {
    const port = Number(vars.SMTP_PORT);
    if (!/^\d+$/.test(vars.SMTP_PORT.trim()) || port < 1 || port > 65535) {
      throw new Error('SMTP_PORT must be an integer between 1 and 65535');
    }
  }
  if (vars.SMTP_SECURE !== undefined && vars.SMTP_SECURE.trim() !== '') {
    parseBooleanSetting(vars.SMTP_SECURE, 'SMTP_SECURE', false);
  }
  return { host, from };
}

const rawNodeEnv = initialNodeEnv;
if (!VALID_NODE_ENVS.includes(rawNodeEnv as AppNodeEnv)) {
  throw new Error('NODE_ENV must be development, test or production');
}
const nodeEnv = rawNodeEnv as AppNodeEnv;
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';
const cookieSecure = boolFromEnv('COOKIE_SECURE', isProduction);

// In production, insecure placeholder secrets must never be accepted.
const accessSecret = required('JWT_ACCESS_SECRET');
const refreshSecret = required('JWT_REFRESH_SECRET');
if (isProduction) {
  validateProductionSecret('JWT_ACCESS_SECRET', accessSecret);
  validateProductionSecret('JWT_REFRESH_SECRET', refreshSecret);
  if (accessSecret === refreshSecret) {
    throw new Error('JWT access and refresh secrets must be different');
  }
  if (!process.env.DB_PASSWORD || process.env.DB_PASSWORD.trim() === '') {
    throw new Error('DB_PASSWORD is required in production');
  }
  if (!cookieSecure) {
    throw new Error('COOKIE_SECURE must be true in production');
  }
  if ((process.env.ALLOW_DEMO_SEED || '').trim().toLowerCase() === 'true') {
    throw new Error('ALLOW_DEMO_SEED must not be enabled in production runtime configuration');
  }
}

const clientOrigins = validateClientOrigins(process.env.CLIENT_URL || 'http://localhost:5173', isProduction);
const rawAppUrl = validateAppUrl(process.env.APP_URL || 'http://localhost:5173', isProduction);

const registrationEnabled = boolFromEnv('REGISTRATION_ENABLED', !isProduction);
const demoCredentialsConfigured = boolFromEnv('DEMO_CREDENTIALS_ENABLED', false);
if (isProduction && demoCredentialsConfigured) {
  throw new Error('DEMO_CREDENTIALS_ENABLED must not be enabled in production');
}
const demoCredentialsEnabled = !isProduction && !isTest && demoCredentialsConfigured;

const mfaRequiredRoles = parseRequiredRoles(process.env.MFA_REQUIRED_ROLES, isProduction);
const mfaEncryptionKeyRaw = process.env.MFA_ENCRYPTION_KEY;
const mfaEncryptionKey = parseMfaEncryptionKey(mfaEncryptionKeyRaw);
if (isProduction && mfaRequiredRoles.length > 0 && !mfaEncryptionKey) {
  throw new Error('MFA_ENCRYPTION_KEY is required in production when MFA is required');
}

validateSmtpEnvironment(process.env);

/** TRUST_PROXY: unset/0/false = disabled; 1/true = one proxy hop; n = n hops; other = Express trust-proxy value. */
function trustProxyFromEnv(): number | boolean | string {
  const raw = (process.env.TRUST_PROXY || '').trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === 'false' || lower === '0') return false;
  if (lower === 'true') return 1;
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (!Number.isSafeInteger(hops) || hops < 1 || hops > 10) throw new Error('TRUST_PROXY hop count must be between 1 and 10');
    return hops;
  }
  if (lower === '*' || lower === 'all') throw new Error('TRUST_PROXY must not trust every proxy; use a hop count or explicit proxy addresses');
  return raw;
}

const dbHost = process.env.DB_HOST || '127.0.0.1';
const dbUser = process.env.DB_USER || 'root';
if (isProduction && ['root', 'admin', 'mysql', 'sys'].includes(dbUser.trim().toLowerCase())) {
  throw new Error('DB_USER must be a dedicated least-privilege application account in production, not root or a shared administrative account');
}
const dbSsl = boolFromEnv('DB_SSL', false);
if (isProduction && !dbSsl && !['127.0.0.1', 'localhost', '::1'].includes(dbHost.trim().toLowerCase())) {
  throw new Error('DB_SSL=true is required for remote MySQL connections in production');
}

const bcryptRounds = intFromEnv('BCRYPT_ROUNDS', 12, { min: isProduction ? 10 : 4, max: 15 });

export function validateApiHost(host: string, production: boolean): string {
  const normalized = host.trim();
  if (!normalized) throw new Error('API_HOST must not be empty');
  if (/[\s/]/.test(normalized)) throw new Error('API_HOST must be a hostname or IP address without scheme or path');
  if (normalized === '*' || normalized === '0.0.0.0' || normalized === '::' || normalized === '[::]') {
    if (production) throw new Error('API_HOST must bind to loopback or a private interface in production, not all interfaces');
    return normalized;
  }
  if (production) {
    const isLoopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(normalized.toLowerCase());
    const ipv4 = normalized.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    let isPrivateIp = false;
    if (ipv4) {
      const octets = ipv4.slice(1).map(Number);
      if (octets.some((o) => o < 0 || o > 255)) throw new Error('API_HOST contains an invalid IPv4 address');
      isPrivateIp =
        octets[0] === 10 ||
        (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
        (octets[0] === 192 && octets[1] === 168);
    }
    const isPrivateIpv6 = /^f[cd][0-9a-f:]+$/i.test(normalized);
    const isHostname = /^[A-Za-z0-9.-]+$/.test(normalized) && !/^\d+(\.\d+){3}$/.test(normalized);
    if (!isLoopback && !isPrivateIp && !isPrivateIpv6 && !isHostname) {
      throw new Error('API_HOST must bind to loopback, a private interface or an explicit private/container hostname in production');
    }
    if (isHostname && /^\d+(\.\d+){1,3}$/.test(normalized)) throw new Error('API_HOST must be loopback or private in production');
  }
  return normalized;
}
const apiHost = validateApiHost(process.env.API_HOST || (isProduction ? '127.0.0.1' : '0.0.0.0'), isProduction);

export const env = {
  nodeEnv,
  isProduction,
  isTest,
  port: intFromEnv('PORT', 4000, { min: 1, max: 65535 }),
  apiHost,
  trustProxy: trustProxyFromEnv(),
  clientOrigins,
  appUrl: rawAppUrl,
  apiDocsEnabled: !isProduction && boolFromEnv('API_DOCS_ENABLED', true),
  registrationEnabled,
  demoCredentialsEnabled,
  db: {
    host: dbHost,
    port: intFromEnv('DB_PORT', 3306, { min: 1, max: 65535 }),
    user: dbUser,
    password: process.env.DB_PASSWORD ?? '',
    name: process.env.DB_NAME || 'medora_hms',
    testName: process.env.DB_TEST_NAME || 'medora_hms_test',
    ssl: dbSsl,
    sslCaPath: process.env.DB_SSL_CA_PATH?.trim() || null,
    serverPublicKeyPath: process.env.DB_SERVER_PUBLIC_KEY_PATH?.trim() || null,
  },
  jwt: {
    accessSecret,
    refreshSecret,
    accessExpiresMinutes: intFromEnv('JWT_ACCESS_EXPIRES_MINUTES', 15, { min: 1, max: 1440 }),
    refreshExpiresDays: intFromEnv('JWT_REFRESH_EXPIRES_DAYS', 7, { min: 1, max: 365 }),
    issuer: 'medora-hms-api',
    audience: 'medora-hms-web',
  },
  bcryptRounds,
  cookieSecure,
  mfa: {
    encryptionKey: mfaEncryptionKey,
    requiredRoles: mfaRequiredRoles,
    issuer: process.env.MFA_ISSUER || 'Medora HMS',
    cleanupRetentionDays: intFromEnv('MFA_CLEANUP_RETENTION_DAYS', 90, { min: 1, max: 3650 }),
  },
  passwordResetTtlMinutes: intFromEnv('PASSWORD_RESET_TTL_MINUTES', 30, { min: 5, max: 240 }),
  emailChangeTtlMinutes: intFromEnv('EMAIL_CHANGE_TTL_MINUTES', 30, { min: 5, max: 240 }),
  logLevel: (process.env.LOG_LEVEL || (isTest ? 'error' : 'info')).toLowerCase(),
};

export type AppEnv = typeof env;

/** Dynamic registration policy so operational config changes and tests are evaluated consistently. */
export function isRegistrationEnabled(): boolean {
  return parseBooleanSetting(process.env.REGISTRATION_ENABLED, 'REGISTRATION_ENABLED', env.registrationEnabled);
}

export function getMfaRequiredRoles(): UserRole[] {
  return parseRequiredRoles(process.env.MFA_REQUIRED_ROLES, env.isProduction);
}

export function isMfaRequiredForRole(role: UserRole): boolean {
  return getMfaRequiredRoles().includes(role);
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  configured: boolean;
}

export function getSmtpSettings(): SmtpSettings {
  const host = (process.env.SMTP_HOST || '').trim();
  const from = (process.env.SMTP_FROM || '').trim();
  const portRaw = (process.env.SMTP_PORT || '587').trim();
  const port = /^\d+$/.test(portRaw) ? Number(portRaw) : 587;
  return {
    host,
    port: port >= 1 && port <= 65535 ? port : 587,
    secure: parseBooleanSetting(process.env.SMTP_SECURE, 'SMTP_SECURE', port === 465),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from,
    configured: Boolean(host && from),
  };
}

export function isEmailPasswordRecoveryEnabled(): boolean {
  return getSmtpSettings().configured;
}
