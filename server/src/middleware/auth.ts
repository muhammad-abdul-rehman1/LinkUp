import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, RequestHandler } from 'express';
import { env } from '../config/env.js';
import { User, type UserDoc } from '../models/User.js';
import { RevokedToken } from '../models/RevokedToken.js';
import { AppError } from '../utils/AppError.js';

export interface TokenClaims {
  userId: string;
  jti: string;
  exp: number;
}

const SESSION_EXPIRED = 'Your session has expired. Please log in again.';

export function signToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    subject: userId,
    jwtid: randomUUID(),
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

function verifyToken(token: string): TokenClaims {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  if (typeof payload === 'string' || !payload.sub || !payload.jti || !payload.exp) {
    throw new Error('Malformed token');
  }
  return { userId: payload.sub, jti: payload.jti, exp: payload.exp };
}

/**
 * Shared by REST and Socket.IO: verifies the signature/expiry, rejects tokens
 * revoked by logout, and makes sure the user still exists.
 */
export async function authenticate(token: string): Promise<{ user: UserDoc; claims: TokenClaims }> {
  let claims: TokenClaims;
  try {
    claims = verifyToken(token);
  } catch {
    throw new AppError(401, SESSION_EXPIRED);
  }
  const [revoked, user] = await Promise.all([
    RevokedToken.exists({ jti: claims.jti }),
    User.findById(claims.userId),
  ]);
  if (revoked || !user) throw new AppError(401, SESSION_EXPIRED);
  return { user, claims };
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new AppError(401, 'Authentication required');

  const { user, claims } = await authenticate(header.slice(7).trim());
  req.user = user;
  req.auth = { jti: claims.jti, exp: claims.exp };
  next();
};

/** Returns the logged-in user, for handlers mounted behind requireAuth. */
export function authUser(req: Request): UserDoc {
  if (!req.user) throw new AppError(401, 'Authentication required');
  return req.user;
}
