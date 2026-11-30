import type { RequestHandler } from 'express';
import { Types } from 'mongoose';
import { Conversation, directKeyFor } from '../models/Conversation.js';
import { User } from '../models/User.js';
import { authUser } from '../middleware/auth.js';
import { currentConversation, isAdmin } from '../middleware/membership.js';
import { deleteUpload, storeUpload } from '../middleware/upload.js';
import {
  broadcastConversation,
  deleteConversation,
  getConversationDTO,
  joinConversationRoom,
  leaveConversationRoom,
  listConversationsFor,
} from '../services/conversation.service.js';
import { createSystemMessage, markConversationRead } from '../services/message.service.js';
import { getIO, rooms } from '../socket/io.js';
import { AppError } from '../utils/AppError.js';
import {
  addMembersSchema,
  createDirectSchema,
  createGroupSchema,
  memberParamSchema,
  updateGroupSchema,
} from '../validators/index.js';

const MAX_GROUP_SIZE = 100;

export const listConversations: RequestHandler = async (req, res) => {
  const me = authUser(req);
  res.json({ conversations: await listConversationsFor(String(me._id)) });
};

export const getConversation: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const conversation = currentConversation(res);
  res.json({ conversation: await getConversationDTO(conversation._id, String(me._id)) });
};

/** Returns the existing 1-to-1 chat with this user, or creates it. */
export const createDirect: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const meId = String(me._id);
  const { userId } = createDirectSchema.parse(req.body ?? {});

  if (userId === meId) throw new AppError(400, 'You cannot start a chat with yourself');
  if (!(await User.exists({ _id: userId }))) throw new AppError(404, 'User not found');

  const directKey = directKeyFor(meId, userId);
  let conversationId = (await Conversation.findOne({ directKey }, { _id: 1 }).lean())?._id;
  let created = false;

  if (!conversationId) {
    try {
      const conversation = await Conversation.create({
        type: 'direct',
        directKey,
        createdBy: me._id,
        members: [
          { user: me._id, role: 'member' },
          { user: new Types.ObjectId(userId), role: 'member' },
        ],
      });
      conversationId = conversation._id;
      created = true;
    } catch (err) {
      // Both users started the chat at the same moment; the unique index rejected the second insert.
      if ((err as { code?: number }).code !== 11000) throw err;
      conversationId = (await Conversation.findOne({ directKey }, { _id: 1 }).lean())?._id;
    }
  }
  if (!conversationId) throw new AppError(500, 'Could not open the conversation');

  if (created) joinConversationRoom(conversationId, [meId, userId]);
  res.status(created ? 201 : 200).json({ conversation: await getConversationDTO(conversationId, meId) });
};

export const createGroup: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const meId = String(me._id);
  const { name, memberIds } = createGroupSchema.parse(req.body ?? {});

  const others = [...new Set(memberIds)].filter((id) => id !== meId);
  if (others.length === 0) throw new AppError(400, 'Add at least one other member');
  if ((await User.countDocuments({ _id: { $in: others } })) !== others.length) {
    throw new AppError(400, 'One or more selected users do not exist');
  }

  const now = new Date();
  const conversation = await Conversation.create({
    type: 'group',
    name,
    createdBy: me._id,
    lastMessageAt: now,
    members: [
      { user: me._id, role: 'admin', joinedAt: now, lastReadAt: now },
      ...others.map((id) => ({ user: new Types.ObjectId(id), role: 'member' as const, joinedAt: now, lastReadAt: now })),
    ],
  });

  joinConversationRoom(conversation._id, [meId, ...others]);
  await createSystemMessage(conversation._id, me._id, `${me.name} created the group "${name}"`);
  await broadcastConversation(conversation._id, 'conversation:new');

  res.status(201).json({ conversation: await getConversationDTO(conversation._id, meId) });
};

/** PATCH /conversations/:id — multipart: optional `name` and optional `image`. Admins only. */
export const updateGroup: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const conversation = currentConversation(res);
  const { name } = updateGroupSchema.parse(req.body ?? {});
  const image = req.file ? await storeUpload(req.file) : undefined;

  const renamed = name !== undefined && name !== conversation.name;
  if (!renamed && !image) throw new AppError(400, 'Nothing to update');

  await Conversation.updateOne(
    { _id: conversation._id },
    { $set: { ...(renamed ? { name } : {}), ...(image ? { image } : {}) } },
  );
  if (image) deleteUpload(conversation.image);

  if (renamed) await createSystemMessage(conversation._id, me._id, `${me.name} renamed the group to "${name}"`);
  if (image) await createSystemMessage(conversation._id, me._id, `${me.name} changed the group photo`);
  await broadcastConversation(conversation._id);

  res.json({ conversation: await getConversationDTO(conversation._id, String(me._id)) });
};

export const addMembers: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const conversation = currentConversation(res);
  const { userIds } = addMembersSchema.parse(req.body ?? {});

  const existing = new Set(conversation.members.map((m) => String(m.user)));
  const toAdd = [...new Set(userIds)].filter((id) => !existing.has(id));
  if (toAdd.length === 0) throw new AppError(400, 'Those users are already in the group');
  if (existing.size + toAdd.length > MAX_GROUP_SIZE) {
    throw new AppError(400, `A group can have at most ${MAX_GROUP_SIZE} members`);
  }

  const users = await User.find({ _id: { $in: toAdd } }, { name: 1 }).lean();
  if (users.length !== toAdd.length) throw new AppError(400, 'One or more selected users do not exist');

  const now = new Date();
  await Conversation.updateOne(
    { _id: conversation._id },
    {
      $push: {
        members: {
          $each: users.map((u) => ({ user: u._id, role: 'member', joinedAt: now, lastReadAt: now, unreadCount: 0 })),
        },
      },
    },
  );

  joinConversationRoom(conversation._id, toAdd);
  await createSystemMessage(conversation._id, me._id, `${me.name} added ${users.map((u) => u.name).join(', ')}`);
  await broadcastConversation(conversation._id, 'conversation:new', toAdd);
  await broadcastConversation(conversation._id, 'conversation:updated', [...existing]);

  res.json({ conversation: await getConversationDTO(conversation._id, String(me._id)) });
};

/** Admins remove someone, or anyone removes themselves (= leave the group). */
export const removeMember: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const meId = String(me._id);
  const conversation = currentConversation(res);
  const { userId } = memberParamSchema.parse(req.params);

  if (conversation.type !== 'group') throw new AppError(400, 'You can only leave or remove members in group chats');
  const leaving = userId === meId;
  if (!leaving && !isAdmin(conversation, meId)) throw new AppError(403, 'Only group admins can remove members');

  const target = conversation.members.find((m) => String(m.user) === userId);
  if (!target) throw new AppError(404, 'That user is not in this group');
  const targetUser = leaving ? me : await User.findById(userId, { name: 1 }).lean();

  await Conversation.updateOne({ _id: conversation._id }, { $pull: { members: { user: target.user } } });
  leaveConversationRoom(conversation._id, userId);
  getIO()
    .to(rooms.user(userId))
    .emit('conversation:removed', {
      conversationId: String(conversation._id),
      name: conversation.name,
      reason: leaving ? 'left' : 'removed',
    });

  const remaining = conversation.members.filter((m) => String(m.user) !== userId);
  if (remaining.length === 0) {
    await deleteConversation(conversation);
    res.status(204).end();
    return;
  }

  // Never leave a group without an admin: promote the longest-standing member.
  if (!remaining.some((m) => m.role === 'admin')) {
    const oldest = remaining.reduce((a, b) => (a.joinedAt <= b.joinedAt ? a : b));
    await Conversation.updateOne(
      { _id: conversation._id, 'members.user': oldest.user },
      { $set: { 'members.$.role': 'admin' } },
    );
  }

  await createSystemMessage(
    conversation._id,
    me._id,
    leaving ? `${me.name} left the group` : `${me.name} removed ${targetUser?.name ?? 'a member'}`,
  );
  await broadcastConversation(conversation._id);
  res.status(204).end();
};

export const markRead: RequestHandler = async (req, res) => {
  const me = authUser(req);
  await markConversationRead(me._id, currentConversation(res)._id);
  res.status(204).end();
};
