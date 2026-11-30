import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const client = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
  picture: string | null;
}

/**
 * Verifies the ID token that the "Sign in with Google" button hands the browser:
 * signature (Google's public keys), expiry, issuer, and that it was issued for
 * OUR client id. Only then do we trust the email in it.
 */
export async function verifyGoogleCredential(credential: string): Promise<GoogleProfile> {
  if (!client || !env.GOOGLE_CLIENT_ID) throw new AppError(503, 'Google sign-in is not enabled on this server');

  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, 'Google sign-in failed. Please try again.');
  }

  if (!payload?.sub || !payload.email) throw new AppError(401, 'Google did not share an email address');
  if (!payload.email_verified) throw new AppError(401, 'Your Google account email is not verified');

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name ?? payload.email.split('@')[0] ?? 'LinkUp user',
    picture: payload.picture ?? null,
  };
}
