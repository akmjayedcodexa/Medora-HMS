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

/** Login: 10 failed attempts per IP per 15 minutes; successful logins are not counted. */
export const loginLimiter = env.isTest
  ? passthrough
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      skipSuccessfulRequests: true,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: limitHandler('Too many sign-in attempts. Please wait 15 minutes before trying again.'),
    });

/** Registration: 10 new account requests per IP per hour. */
export const registerLimiter = env.isTest
  ? passthrough
  : rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: 10,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: limitHandler('Too many registration attempts. Please try again later.'),
    });

/** Broad API safeguard: 5,000 requests per IP per 15 minutes (headroom for hospital NAT/QA bursts). */
export const apiLimiter = env.isTest
  ? passthrough
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 5000,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: limitHandler('Too many requests. Please slow down and try again shortly.'),
    });
