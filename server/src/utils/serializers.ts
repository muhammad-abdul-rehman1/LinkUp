import type { Types } from 'mongoose';
import type { UserDoc } from '../models/User.js';
import { isOnline } from '../socket/presence.js';

export interface PublicUserSource {
  _id: Types.ObjectId | string;
  name: string;
  email: string;
  avatar?: string | null;
  lastSeen?: Date | null;
}

/** What other users may see about a user, plus live online status. */
export function toPublicUser(user: PublicUserSource) {
  const id = String(user._id);
  return {
    _id: id,
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? null,
    lastSeen: user.lastSeen ?? null,
    isOnline: isOnline(id),
  };
}

/** The logged-in user's own profile (never includes the password hash). */
export function toSelfUser(user: UserDoc) {
  return {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? null,
    lastSeen: user.lastSeen,
    createdAt: user.createdAt,
  };
}
