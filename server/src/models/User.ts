import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  avatar: string | null;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // select:false → the hash is never loaded unless a query explicitly asks for it
    password: { type: String, required: true, select: false },
    avatar: { type: String, default: null },
    lastSeen: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      // Second line of defence: even if a query selected the hash, never serialise it.
      transform(_doc, ret) {
        delete (ret as { password?: unknown }).password;
        return ret;
      },
    },
  },
);

/** Fields that other users are allowed to see. */
export const PUBLIC_USER_FIELDS = 'name email avatar lastSeen';

export type UserDoc = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
