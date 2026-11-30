import { Schema, model } from 'mongoose';

/**
 * JWTs are stateless, so "logout" stores the token's id (jti) here until the
 * token would have expired anyway. The TTL index makes MongoDB delete it then.
 */
const revokedTokenSchema = new Schema({
  jti: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RevokedToken = model('RevokedToken', revokedTokenSchema);
