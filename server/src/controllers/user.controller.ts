import type { RequestHandler } from 'express';
import { PUBLIC_USER_FIELDS, User } from '../models/User.js';
import { authUser } from '../middleware/auth.js';
import { deleteUpload, storeUpload } from '../middleware/upload.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/sanitize.js';
import { toPublicUser, toSelfUser } from '../utils/serializers.js';
import { idParamSchema, searchUsersSchema, updateProfileSchema } from '../validators/index.js';

export const searchUsers: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const { q } = searchUsersSchema.parse(req.query);
  const pattern = new RegExp(escapeRegex(q), 'i');

  const users = await User.find(
    { _id: { $ne: me._id }, $or: [{ name: pattern }, { email: pattern }] },
    PUBLIC_USER_FIELDS,
  )
    .sort({ name: 1 })
    .limit(20)
    .lean();

  res.json({ users: users.map(toPublicUser) });
};

export const getUser: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  const user = await User.findById(id, PUBLIC_USER_FIELDS).lean();
  if (!user) throw new AppError(404, 'User not found');
  res.json({ user: toPublicUser(user) });
};

/** PATCH /users/me — multipart: optional `name` field and optional `avatar` image. */
export const updateMe: RequestHandler = async (req, res) => {
  const user = authUser(req);
  const { name } = updateProfileSchema.parse(req.body ?? {});
  if (!name && !req.file) throw new AppError(400, 'Nothing to update');

  const oldAvatar = user.avatar;
  if (name) user.name = name;
  if (req.file) user.avatar = await storeUpload(req.file);
  await user.save();

  if (req.file && oldAvatar) deleteUpload(oldAvatar);
  res.json({ user: toSelfUser(user) });
};
