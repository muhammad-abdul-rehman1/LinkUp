import type { Request } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const common = { standardHeaders: 'draft-8', legacyHeaders: false } as const;

/** Key = client IP + the email in the body, so one attacker can't lock everyone out. */
function ipAndEmail(req: Request): string {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${ipKeyGenerator(req.ip ?? 'unknown')}:${email}`;
}

/** Broad limit for register + login per IP. */
export const authLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 50,
  message: { message: 'Too many attempts. Please try again in a few minutes.' },
});

/**
 * Brute-force protection: 5 failed logins per minute for the same IP + email.
 * Successful logins don't count against the limit.
 */
export const loginLimiter = rateLimit({
  ...common,
  windowMs: 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: ipAndEmail,
  message: { message: 'Too many login attempts. Please wait a minute and try again.' },
});

/** Guessing a 6-digit code: 10 tries per 15 minutes per IP + email (and 5 per code, see the service). */
export const verifyLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: ipAndEmail,
  message: { message: 'Too many attempts. Please wait a few minutes and try again.' },
});

/** Resending verification emails: 5 per 15 minutes per IP + email. */
export const resendLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: ipAndEmail,
  message: { message: 'Too many emails requested. Please wait a few minutes.' },
});

/** Per-user limit on sending/editing messages (runs after requireAuth). */
export const messageLimiter = rateLimit({
  ...common,
  windowMs: 10 * 1000,
  limit: 30,
  keyGenerator: (req) => (req.user ? `user:${String(req.user._id)}` : ipKeyGenerator(req.ip ?? 'unknown')),
  message: { message: 'You are sending messages too fast. Slow down a little.' },
});
