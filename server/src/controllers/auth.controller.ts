import type { RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { RevokedToken } from '../models/RevokedToken.js';
import { authUser, signToken } from '../middleware/auth.js';
import { getIO, rooms } from '../socket/io.js';
import { AppError } from '../utils/AppError.js';
import { toSelfUser } from '../utils/serializers.js';
import { loginSchema, registerSchema } from '../validators/index.js';

const BCRYPT_ROUNDS = 12;
// Compared against when the email doesn't exist, so the response time doesn't
// reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing-safety', BCRYPT_ROUNDS);

export const register: RequestHandler = async (req, res) => {
  const { name, email, password } = registerSchema.parse(req.body ?? {});

  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists');

  const user = await User.create({ name, email, password: await bcrypt.hash(password, BCRYPT_ROUNDS) });
  res.status(201).json({ token: signToken(String(user._id)), user: toSelfUser(user) });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = loginSchema.parse(req.body ?? {});

  const user = await User.findOne({ email }).select('+password');
  const valid = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !valid) throw new AppError(401, 'Invalid email or password');

  res.json({ token: signToken(String(user._id)), user: toSelfUser(user) });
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
