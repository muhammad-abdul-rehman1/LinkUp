import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IVerification {
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  sentAt: Date;
}

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  /** bcrypt hash; null for accounts that only sign in with Google. */
  password: string | null;
  googleId?: string;
  emailVerified: boolean;
  /** Pending email-verification code (hashed). */
  verification: IVerification | null;
  avatar: string | null;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

const verificationSchema = new Schema<IVerification>(
  {
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    sentAt: { type: Date, required: true },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // select:false → secrets are never loaded unless a query explicitly asks for them
    password: { type: String, default: null, select: false },
    googleId: { type: String },
    emailVerified: { type: Boolean, default: false },
    verification: { type: verificationSchema, default: null, select: false },
    avatar: { type: String, default: null },
    lastSeen: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      // Second line of defence: even if a query selected them, never serialise secrets.
      transform(_doc, ret) {
        const out = ret as { password?: unknown; verification?: unknown };
        delete out.password;
        delete out.verification;
        return ret;
      },
    },
  },
);

// Unique only among accounts that actually have a Google id.
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

/** Fields that other users are allowed to see. */
export const PUBLIC_USER_FIELDS = 'name email avatar lastSeen';

export type UserDoc = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
