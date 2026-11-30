import type { PopulateOptions, QueryFilter, Types } from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Message, type IMessage } from '../models/Message.js';
import { AppError } from '../utils/AppError.js';
import { getIO, rooms } from '../socket/io.js';

type Id = string | Types.ObjectId;

/** Mongoose's strict filter types don't model dotted array paths like 'seenBy.user'. */
const messageFilter = (filter: Record<string, unknown>) => filter as QueryFilter<IMessage>;

export const MESSAGE_POPULATE: PopulateOptions[] = [
  { path: 'sender', select: 'name avatar' },
  {
    path: 'replyTo',
    select: 'content type attachment sender deletedAt',
    populate: { path: 'sender', select: 'name' },
  },
];

export async function getMessageDTO(messageId: Id) {
  return Message.findById(messageId).populate(MESSAGE_POPULATE).lean();
}

/** "Ali added Sara" style messages. They don't count as unread. */
export async function createSystemMessage(conversationId: Id, actorId: Id, content: string): Promise<void> {
  const message = await Message.create({ conversation: conversationId, sender: actorId, type: 'system', content });
  await Conversation.updateOne(
    { _id: conversationId },
    { $set: { lastMessage: message._id, lastMessageAt: message.createdAt } },
  );
  const dto = await getMessageDTO(message._id);
  getIO().to(rooms.conv(conversationId)).emit('message:new', { message: dto, clientId: null });
}

/*
 * Read receipts use an "up to" watermark instead of message id lists:
 * "user X has received/seen every message in conversation C created at or
 * before T". One updateMany covers any number of messages, and the client
 * applies the same rule to its cache.
 */
function othersMessagesUpTo(conversationId: Id, userId: Id, upTo: Date) {
  return {
    conversation: conversationId,
    sender: { $ne: userId },
    type: { $ne: 'system' },
    createdAt: { $lte: upTo },
  };
}

function emitStatus(conversationId: Id, userId: Id, kind: 'delivered' | 'seen', upTo: Date): void {
  getIO()
    .to(rooms.conv(conversationId))
    .emit('message:status', {
      conversationId: String(conversationId),
      userId: String(userId),
      kind,
      upTo: upTo.toISOString(),
    });
}

export async function markDelivered(userId: Id, conversationId: Id, upTo: Date): Promise<void> {
  const result = await Message.updateMany(
    messageFilter({ ...othersMessagesUpTo(conversationId, userId, upTo), 'deliveredTo.user': { $ne: userId } }),
    { $push: { deliveredTo: { user: userId, at: new Date() } } },
  );
  if (result.modifiedCount > 0) emitStatus(conversationId, userId, 'delivered', upTo);
}

/** Called when a user comes online: everything sent to them while offline is now delivered. */
export async function markPendingDelivered(userId: Id, conversationIds: string[]): Promise<void> {
  if (conversationIds.length === 0) return;
  const now = new Date();
  const filter = messageFilter({
    conversation: { $in: conversationIds },
    sender: { $ne: userId },
    type: { $ne: 'system' },
    createdAt: { $lte: now },
    'deliveredTo.user': { $ne: userId },
  });
  const pending = await Message.distinct('conversation', filter);
  if (pending.length === 0) return;
  await Message.updateMany(filter, { $push: { deliveredTo: { user: userId, at: now } } });
  for (const conversationId of pending) emitStatus(conversationId, userId, 'delivered', now);
}

/** Marks everything in a conversation as seen by the user and clears their unread badge. */
export async function markConversationRead(userId: Id, conversationId: Id): Promise<void> {
  const now = new Date();
  const result = await Conversation.updateOne(
    { _id: conversationId, 'members.user': userId },
    { $set: { 'members.$.unreadCount': 0, 'members.$.lastReadAt': now } },
  );
  if (result.matchedCount === 0) throw new AppError(404, 'Conversation not found');

  const base = othersMessagesUpTo(conversationId, userId, now);
  const seen = await Message.updateMany(
    messageFilter({ ...base, 'seenBy.user': { $ne: userId } }),
    { $push: { seenBy: { user: userId, at: now } } },
  );
  // Seen implies delivered (e.g. the user opened the chat before the delivered ack arrived).
  await Message.updateMany(
    messageFilter({ ...base, 'deliveredTo.user': { $ne: userId } }),
    { $push: { deliveredTo: { user: userId, at: now } } },
  );

  if (seen.modifiedCount > 0) emitStatus(conversationId, userId, 'seen', now);
  // Lets the user's other tabs clear the badge too.
  getIO().to(rooms.user(userId)).emit('conversation:read', { conversationId: String(conversationId) });
}
