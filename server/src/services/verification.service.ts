import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { Types } from 'mongoose';
import { env } from '../config/env.js';
import { User, type UserDoc } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { sendVerificationEmail } from './email.service.js';

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

// Codes are stored hashed (with the server secret as pepper), like passwords.
const hashCode = (code: string) => createHash('sha256').update(`${env.JWT_SECRET}:${code}`).digest();

/**
 * Generates a new 6-digit code and emails it. Rate-limited to one email per
 * minute per account. Returns how many seconds until another one may be sent.
 */
export async function sendVerificationCode(userId: Types.ObjectId): Promise<{ sent: boolean; retryAfter: number }> {
  const user = await User.findById(userId).select('+verification');
  if (!user || user.emailVerified) return { sent: false, retryAfter: 0 };

  const sentAt = user.verification?.sentAt?.getTime();
  if (sentAt && Date.now() - sentAt < RESEND_COOLDOWN_MS) {
    return { sent: false, retryAfter: Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - sentAt)) / 1000) };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  user.verification = {
    codeHash: hashCode(code).toString('hex'),
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
    attempts: 0,
    sentAt: new Date(),
  };
  await user.save();

  try {
    await sendVerificationEmail({ to: user.email, name: user.name, code });
  } catch (err) {
    console.error('Failed to send verification email:', err);
    // Let them retry straight away instead of waiting out the cooldown.
    await User.updateOne({ _id: user._id }, { $set: { verification: null } });
    throw new AppError(502, "We couldn't send the verification email. Please try again in a moment.");
  }
  return { sent: true, retryAfter: RESEND_COOLDOWN_MS / 1000 };
}

/** Checks a code and marks the email as verified. Returns the now-verified user. */
export async function confirmVerificationCode(email: string, code: string): Promise<UserDoc> {
  const user = await User.findOne({ email }).select('+verification');
  if (!user) throw new AppError(400, 'Incorrect or expired code');
  if (user.emailVerified) throw new AppError(400, 'This email is already verified. Please log in.', undefined, 'ALREADY_VERIFIED');

  const pending = user.verification;
  if (!pending || pending.expiresAt.getTime() < Date.now()) {
    throw new AppError(400, 'This code has expired. Request a new one.', undefined, 'CODE_EXPIRED');
  }
  if (pending.attempts >= MAX_ATTEMPTS) {
    throw new AppError(429, 'Too many incorrect attempts. Request a new code.', undefined, 'CODE_EXPIRED');
  }

  if (!timingSafeEqual(hashCode(code), Buffer.from(pending.codeHash, 'hex'))) {
    await User.updateOne({ _id: user._id }, { $inc: { 'verification.attempts': 1 } });
    const left = MAX_ATTEMPTS - pending.attempts - 1;
    throw new AppError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Incorrect code. Request a new one.');
  }

  user.emailVerified = true;
  user.verification = null;
  await user.save();
  return user;
}
