import type { RequestHandler } from 'express';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { authUser } from '../middleware/auth.js';
import { currentConversation } from '../middleware/membership.js';
import { deleteUpload, isImageMime, storeUpload } from '../middleware/upload.js';
import { getMessageDTO, MESSAGE_POPULATE } from '../services/message.service.js';
import { getIO, rooms } from '../socket/io.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeFileName } from '../utils/sanitize.js';
import {
  editMessageSchema,
  idParamSchema,
  listMessagesSchema,
  sendMessageSchema,
} from '../validators/index.js';

/** GET /conversations/:id/messages?before=<messageId>&limit=30 — newest page first. */
export const listMessages: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const conversation = currentConversation(res);
  const { before, limit } = listMessagesSchema.parse(req.query);

  const filter: Record<string, unknown> = { conversation: conversation._id };
  if (before) filter._id = { $lt: before };
  // People added to a group later don't see the history from before they joined.
  if (conversation.type === 'group') {
    const member = conversation.members.find((m) => String(m.user) === String(me._id));
    if (member) filter.createdAt = { $gte: member.joinedAt };
  }

  // Fetch one extra row to know whether an older page exists.
  const rows = await Message.find(filter).sort({ _id: -1 }).limit(limit + 1).populate(MESSAGE_POPULATE).lean();
  const hasMore = rows.length > limit;
  const page = (hasMore ? rows.slice(0, limit) : rows).reverse();

  res.json({ messages: page, hasMore, nextCursor: hasMore && page[0] ? String(page[0]._id) : null });
};

/** POST /conversations/:id/messages — JSON, or multipart with a `file` (max 5 MB). */
export const sendMessage: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const conversation = currentConversation(res);
  const { content, replyTo, clientId } = sendMessageSchema.parse(req.body ?? {});
  const file = req.file;

  if (!content && !file) throw new AppError(400, 'A message needs text or a file');
  if (replyTo && !(await Message.exists({ _id: replyTo, conversation: conversation._id }))) {
    throw new AppError(400, 'The message you are replying to no longer exists');
  }

  // Stored only after all checks pass, so rejected requests don't leave files behind.
  const attachment = file
    ? { url: await storeUpload(file), name: sanitizeFileName(file.originalname), size: file.size, mimeType: file.mimetype }
    : null;

  const message = await Message.create({
    conversation: conversation._id,
    sender: me._id,
    type: file ? (isImageMime(file.mimetype) ? 'image' : 'file') : 'text',
    content,
    attachment,
    replyTo: replyTo ?? null,
  });

  // Bump the conversation and add 1 unread for everyone except the sender.
  await Conversation.updateOne(
    { _id: conversation._id },
    {
      $set: { lastMessage: message._id, lastMessageAt: message.createdAt },
      $inc: { 'members.$[other].unreadCount': 1 },
    },
    { arrayFilters: [{ 'other.user': { $ne: me._id } }] },
  );

  const dto = await getMessageDTO(message._id);
  // clientId lets the sender's tabs swap their optimistic bubble for the real one.
  getIO().to(rooms.conv(conversation._id)).emit('message:new', { message: dto, clientId: clientId ?? null });
  res.status(201).json({ message: dto, clientId: clientId ?? null });
};

/** Loads a message the current user sent, in a conversation they still belong to. */
async function loadOwnMessage(messageId: string, userId: string) {
  const message = await Message.findById(messageId);
  if (!message || !(await Conversation.exists({ _id: message.conversation, 'members.user': userId }))) {
    throw new AppError(404, 'Message not found');
  }
  if (String(message.sender) !== userId) throw new AppError(403, 'You can only change your own messages');
  if (message.type === 'system' || message.deletedAt) throw new AppError(400, 'This message can no longer be changed');
  return message;
}

async function broadcastUpdate(messageId: string, conversationId: string) {
  const dto = await getMessageDTO(messageId);
  getIO().to(rooms.conv(conversationId)).emit('message:updated', { message: dto });
  return dto;
}

export const editMessage: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const { id } = idParamSchema.parse(req.params);
  const { content } = editMessageSchema.parse(req.body ?? {});

  const message = await loadOwnMessage(id, String(me._id));
  message.content = content;
  message.editedAt = new Date();
  await message.save();

  res.json({ message: await broadcastUpdate(id, String(message.conversation)) });
};

/** Delete for everyone: the bubble stays as "This message was deleted". */
export const deleteMessage: RequestHandler = async (req, res) => {
  const me = authUser(req);
  const { id } = idParamSchema.parse(req.params);

  const message = await loadOwnMessage(id, String(me._id));
  const attachmentUrl = message.attachment?.url;
  message.content = '';
  message.attachment = null;
  message.deletedAt = new Date();
  await message.save();
  deleteUpload(attachmentUrl);

  res.json({ message: await broadcastUpdate(id, String(message.conversation)) });
};
