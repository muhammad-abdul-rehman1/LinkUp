import type { RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User, type UserDoc } from '../models/User.js';
import { RevokedToken } from '../models/RevokedToken.js';
import { authUser, signToken } from '../middleware/auth.js';
import { emailDelivery } from '../services/email.service.js';
import { verifyGoogleCredential } from '../services/google.service.js';
import { confirmVerificationCode, sendVerificationCode } from '../services/verification.service.js';
import { getIO, rooms } from '../socket/io.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeText } from '../utils/sanitize.js';
import { toSelfUser } from '../utils/serializers.js';
import {
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '../validators/index.js';

const BCRYPT_ROUNDS = 12;
// Compared against when the email doesn't exist, so the response time doesn't
// reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing-safety', BCRYPT_ROUNDS);

const session = (user: UserDoc) => ({ token: signToken(String(user._id)), user: toSelfUser(user) });

/** GET /auth/config: public settings the login page needs. */
export const authConfig: RequestHandler = (_req, res) => {
  res.json({ googleClientId: env.GOOGLE_CLIENT_ID ?? null, emailDelivery });
};

/**
 * Creates the account (unverified) and emails a 6-digit code. No session is
 * issued until the code is confirmed via /auth/verify-email.
 */
export const register: RequestHandler = async (req, res) => {
  const { name, email, password } = registerSchema.parse(req.body ?? {});
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let user = await User.findOne({ email });
  if (user?.emailVerified) throw new AppError(409, 'An account with this email already exists');

  if (user) {
    // An unverified leftover (e.g. the code expired). The account belongs to
    // whoever can read the inbox, so let a new sign-up replace its details.
    user.name = name;
    user.password = passwordHash;
    await user.save();
  } else {
    user = await User.create({ name, email, password: passwordHash });
  }

  const { retryAfter } = await sendVerificationCode(user._id);
  res.status(201).json({ verificationRequired: true, email: user.email, retryAfter });
};

export const verifyEmail: RequestHandler = async (req, res) => {
  const { email, code } = verifyEmailSchema.parse(req.body ?? {});
  const user = await confirmVerificationCode(email, code);
  res.json(session(user));
};

export const resendVerification: RequestHandler = async (req, res) => {
  const { email } = resendVerificationSchema.parse(req.body ?? {});
  const user = await User.findOne({ email }, { _id: 1, emailVerified: 1 });
  if (user && !user.emailVerified) {
    const { sent, retryAfter } = await sendVerificationCode(user._id);
    if (!sent) throw new AppError(429, `Please wait ${retryAfter}s before requesting another code.`, { retryAfter });
    res.json({ message: 'A new code is on its way.', retryAfter });
    return;
  }
  // Same answer whether or not the account exists.
  res.json({ message: 'If that account needs verifying, a new code is on its way.', retryAfter: 60 });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = loginSchema.parse(req.body ?? {});

  const user = await User.findOne({ email }).select('+password');
  const valid = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !valid) {
    if (user && !user.password && user.googleId) {
      throw new AppError(400, 'This account uses Google sign-in. Use "Continue with Google".', undefined, 'USE_GOOGLE');
    }
    throw new AppError(401, 'Invalid email or password');
  }

  if (!user.emailVerified) {
    const { retryAfter } = await sendVerificationCode(user._id);
    throw new AppError(
      403,
      'Please verify your email first. Check your inbox for the 6-digit code.',
      { email: user.email, retryAfter },
      'EMAIL_NOT_VERIFIED',
    );
  }

  res.json(session(user));
};

/** POST /auth/google { credential }: sign in or sign up with a Google ID token. */
export const googleLogin: RequestHandler = async (req, res) => {
  const { credential } = googleLoginSchema.parse(req.body ?? {});
  const profile = await verifyGoogleCredential(credential);

  let user = await User.findOne({ googleId: profile.googleId });

  if (!user) {
    user = await User.findOne({ email: profile.email });
    if (user) {
      // Same email already registered: Google has proven they own it, so link the accounts.
      // If that account was never verified, its password may have been set by someone
      // else who typed this email, so drop it.
      if (!user.emailVerified) user.password = null;
      user.googleId = profile.googleId;
      user.emailVerified = true;
      user.verification = null;
      if (!user.avatar && profile.picture) user.avatar = profile.picture;
      await user.save();
    } else {
      const cleanName = sanitizeText(profile.name).slice(0, 50);
      user = await User.create({
        name: cleanName.length >= 2 ? cleanName : 'LinkUp user',
        email: profile.email,
        googleId: profile.googleId,
        emailVerified: true,
        avatar: profile.picture,
      });
    }
  }

  res.json(session(user));
};

export const logout: RequestHandler = async (req, res) => {
  const user = authUser(req);
  const { jti, exp } = req.auth!;

  await RevokedToken.updateOne(
    { jti },
    { $setOnInsert: { jti, expiresAt: new Date(exp * 1000) } },
    { upsert: true },
  );

  // Close the live sockets that were opened with this token.
  const sockets = await getIO().in(rooms.user(String(user._id))).fetchSockets();
  for (const socket of sockets) if (socket.data.jti === jti) socket.disconnect(true);

  res.status(204).end();
};

export const me: RequestHandler = (req, res) => {
  res.json({ user: toSelfUser(authUser(req)) });
};
