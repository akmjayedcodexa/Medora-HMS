import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { env } from '../config/env';

function limitHandler(message: string) {
  return (_req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message },
    });
  };
}

const passthrough: import('express').RequestHandler = (_req, _res, next) => next();

export interface RateLimitFactoryOptions {
  windowMs: number;
  limit: number;
  message: string;
  skipSuccessfulRequests?: boolean;
  keyGenerator?: (req: Request) => string;
  enabled?: boolean;
}

/**
 * Build a real express-rate-limit middleware. Exported so tests can exercise
 * rate limiting directly without relying on the normal test-mode bypass.
 */
export function createRateLimiter(options: RateLimitFactoryOptions): import('express').RequestHandler {
  if (options.enabled === false) return passthrough;
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(options.keyGenerator ? { keyGenerator: options.keyGenerator } : {}),
    handler: limitHandler(options.message),
  });
}

function protectedLimiter(options: RateLimitFactoryOptions): import('express').RequestHandler {
  const limiter = createRateLimiter(options);
  return (req, res, next) => {
    // Normal tests bypass limits for speed and determinism. Security tests can
    // set RATE_LIMIT_TEST_ENFORCE=true to exercise the real limiter/route wiring.
    if (env.isTest && process.env.RATE_LIMIT_TEST_ENFORCE !== 'true') {
      next();
      return;
    }
    limiter(req, res, next);
  };
}

/** Login: 10 failed attempts per IP per 15 minutes; successful logins are not counted. */
export const loginLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: 'Too many sign-in attempts. Please wait 15 minutes before trying again.',
});

/** Login by account: 10 failed attempts per email per 15 minutes across IPs. */
export const loginAccountLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `account:${email}` : `ip:${req.ip || 'unknown'}`;
  },
  message: 'Too many sign-in attempts for this account. Please wait 15 minutes before trying again.',
});

/** Registration: 10 new account requests per IP per hour. */
export const registerLimiter = protectedLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'Too many registration attempts. Please try again later.',
});

/** Password recovery: 5 email reset requests per IP per 15 minutes. */
export const passwordRecoveryLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many password recovery attempts. Please wait before trying again.',
});

/** Password reset submission: 10 attempts per IP per 15 minutes. */
export const passwordResetLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many password reset attempts. Please wait before trying again.',
});

/** Email-change confirmation submission: 10 attempts per IP per 15 minutes. */
export const emailChangeLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many email verification attempts. Please wait before trying again.',
});

/** MFA verification: 10 failed attempts per IP per 15 minutes. */
export const mfaLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: 'Too many multi-factor verification attempts. Please wait 15 minutes before trying again.',
});

/** Cookie refresh: generous limit against token-stuffing / replay bursts. */
export const refreshLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  message: 'Too many session refresh requests. Please try again shortly.',
});

/** Sensitive account administration and security changes: 60 per 15 minutes. */
export const sensitiveActionLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: 'Too many sensitive security operations. Please wait before trying again.',
});

/** Broad API safeguard: 5,000 requests per IP per 15 minutes (headroom for hospital NAT/QA bursts). */
export const apiLimiter = protectedLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5000,
  message: 'Too many requests. Please slow down and try again shortly.',
});
