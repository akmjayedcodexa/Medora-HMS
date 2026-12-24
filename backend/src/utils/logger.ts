import { env } from '../config/env';
import { sanitizeErrorForLog, sanitizeLogText } from './logSanitizer';

type LogMeta = Record<string, unknown>;

const LEVELS: Record<string, number> = { error: 0, warn: 1, info: 2, debug: 3 };
const configuredLevel = LEVELS[env.logLevel] ?? LEVELS.info;

const REDACTED_KEYS = /password|token|secret|authorization|cookie|code|hash/i;

function sanitize(meta: LogMeta): LogMeta {
  const safe: LogMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.test(key)) {
      safe[key] = '[redacted]';
    } else if (value instanceof Error) {
      safe[key] = sanitizeErrorForLog(value);
    } else if (typeof value === 'string' && REDACTED_KEYS.test(key)) {
      safe[key] = '[redacted]';
    } else if (typeof value === 'string' && /token|url|secret|password|authorization|cookie/i.test(value)) {
      safe[key] = sanitizeLogText(value);
    } else {
      safe[key] = value;
    }
  }
  return safe;
}

function write(level: keyof typeof LEVELS, message: string, meta: LogMeta = {}): void {
  if ((LEVELS[level] ?? 2) > configuredLevel) return;
  if (env.isTest && level !== 'error') return;
  const line = JSON.stringify({ timestamp: new Date().toISOString(), level, message, ...sanitize(meta) });
  if (level === 'error') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

/** Minimal structured JSON logger with redaction of common secret-bearing keys. */
export const logger = {
  error: (message: string, meta?: LogMeta) => write('error', message, meta),
  warn: (message: string, meta?: LogMeta) => write('warn', message, meta),
  info: (message: string, meta?: LogMeta) => write('info', message, meta),
  debug: (message: string, meta?: LogMeta) => write('debug', message, meta),
};
