import crypto from 'crypto';

/** Redact URLs, token-like strings and credential assignments from log text. */
export function sanitizeLogText(input: string): string {
  return input
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted-token]')
    .replace(/\b(?:[a-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/gi, '[redacted-token]')
    .replace(/(password|passwd|secret|token|authorization|cookie|api[_-]?key|mfa[_-]?code|recovery[_-]?code)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .slice(0, 300);
}

export interface SanitizedError {
  name: string;
  code?: string;
  message: string;
}

/** Convert arbitrary errors into safe, short metadata for logs (never raw request bodies). */
export function sanitizeErrorForLog(error: unknown): SanitizedError {
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code;
    const result: SanitizedError = {
      name: error.name || 'Error',
      message: sanitizeLogText(error.message || 'No error message'),
    };
    if (typeof code === 'string' && /^[A-Z0-9_-]{1,64}$/i.test(code)) result.code = code;
    return result;
  }
  return { name: 'Error', message: sanitizeLogText(String(error ?? 'Unknown error')) };
}

export function fingerprintToken(value: string): string {
  // Never log token values; a short hash is only useful for internal correlation.
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 8);
}
