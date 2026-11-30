import type { PopulateOptions, Types } from 'mongoose';
import { Conversation, type IConversation, type MemberRole } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { PUBLIC_USER_FIELDS } from '../models/User.js';
import { deleteUpload } from '../middleware/upload.js';
import { getIO, rooms } from '../socket/io.js';
import { toPublicUser, type PublicUserSource } from '../utils/serializers.js';

interface PopulatedMember {
  user: PublicUserSource | null;
  role: MemberRole;
  joinedAt: Date;
  lastReadAt: Date;
  unreadCount: number;
}

interface PopulatedConversation extends Omit<IConversation, 'members' | 'lastMessage'> {
  members: PopulatedMember[];
  lastMessage: Record<string, unknown> | null;
}

const CONVERSATION_POPULATE: PopulateOptions[] = [
  { path: 'members.user', select: PUBLIC_USER_FIELDS },
  { path: 'lastMessage', populate: { path: 'sender', select: 'name avatar' } },
];

/** Shapes a conversation for one viewer (unreadCount is per user). */
function toConversationDTO(conversation: PopulatedConversation, viewerId: string) {
  const me = conversation.members.find((m) => m.user && String(m.user._id) === viewerId);
  return {
    _id: String(conversation._id),
    type: conversation.type,
    name: conversation.name ?? null,
    image: conversation.image ?? null,
    createdBy: String(conversation.createdBy),
    members: conversation.members
      .filter((m): m is PopulatedMember & { user: PublicUserSource } => m.user !== null)
      .map((m) => ({ user: toPublicUser(m.user), role: m.role, joinedAt: m.joinedAt })),
    lastMessage: conversation.lastMessage ?? null,
    lastMessageAt: conversation.lastMessageAt,
    createdAt: conversation.createdAt,
    unreadCount: me?.unreadCount ?? 0,
  };
}

export type ConversationDTO = ReturnType<typeof toConversationDTO>;

/**
 * The sidebar list. A direct chat stays hidden from the other person until
 * its first message, so starting a chat and leaving it empty doesn't notify anyone.
 */
export async function listConversationsFor(userId: string): Promise<ConversationDTO[]> {
  const conversations = await Conversation.find({
    'members.user': userId,
    $or: [{ type: 'group' }, { lastMessage: { $ne: null } }, { createdBy: userId }],
  })
    .sort({ lastMessageAt: -1 })
    .populate(CONVERSATION_POPULATE)
    .lean<PopulatedConversation[]>();
  return conversations.map((c) => toConversationDTO(c, userId));
}

export async function getConversationDTO(
  conversationId: string | Types.ObjectId,
  viewerId: string,
): Promise<ConversationDTO | null> {
  const conversation = await Conversation.findById(conversationId)
    .populate(CONVERSATION_POPULATE)
    .lean<PopulatedConversation>();
  return conversation ? toConversationDTO(conversation, viewerId) : null;
}

/** Sends each member their own copy of the conversation (unread counts differ). */
export async function broadcastConversation(
  conversationId: string | Types.ObjectId,
  event: 'conversation:new' | 'conversation:updated' = 'conversation:updated',
  onlyUserIds?: string[],
): Promise<void> {
  const conversation = await Conversation.findById(conversationId)
    .populate(CONVERSATION_POPULATE)
    .lean<PopulatedConversation>();
  if (!conversation) return;

  const io = getIO();
  for (const member of conversation.members) {
    if (!member.user) continue;
    const userId = String(member.user._id);
    if (onlyUserIds && !onlyUserIds.includes(userId)) continue;
    io.to(rooms.user(userId)).emit(event, toConversationDTO(conversation, userId));
  }
}

/** Adds every open socket of these users to the conversation room. */
export function joinConversationRoom(conversationId: string | Types.ObjectId, userIds: string[]): void {
  const io = getIO();
  for (const userId of userIds) io.in(rooms.user(userId)).socketsJoin(rooms.conv(conversationId));
}

export function leaveConversationRoom(conversationId: string | Types.ObjectId, userId: string): void {
  getIO().in(rooms.user(userId)).socketsLeave(rooms.conv(conversationId));
}

export async function conversationIdsFor(userId: string): Promise<string[]> {
  const conversations = await Conversation.find({ 'members.user': userId }, { _id: 1 }).lean();
  return conversations.map((c) => String(c._id));
}

/** Removes a conversation, its messages and every file they referenced. */
export async function deleteConversation(conversation: IConversation): Promise<void> {
  const withFiles = await Message.find(
    { conversation: conversation._id, attachment: { $ne: null } },
    { attachment: 1 },
  ).lean();
  for (const message of withFiles) deleteUpload(message.attachment?.url);
  deleteUpload(conversation.image);

  await Message.deleteMany({ conversation: conversation._id });
  await Conversation.deleteOne({ _id: conversation._id });
}
