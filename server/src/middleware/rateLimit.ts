import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const common = { standardHeaders: 'draft-8', legacyHeaders: false } as const;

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
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${ipKeyGenerator(req.ip ?? 'unknown')}:${email}`;
  },
  message: { message: 'Too many login attempts. Please wait a minute and try again.' },
});

/** Per-user limit on sending/editing messages (runs after requireAuth). */
export const messageLimiter = rateLimit({
  ...common,
  windowMs: 10 * 1000,
  limit: 30,
  keyGenerator: (req) => (req.user ? `user:${String(req.user._id)}` : ipKeyGenerator(req.ip ?? 'unknown')),
  message: { message: 'You are sending messages too fast. Slow down a little.' },
});
