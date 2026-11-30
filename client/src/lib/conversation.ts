import type { Conversation, Message, User } from '../types';
import { firstName } from './format';

export function otherMember(conversation: Conversation, meId: string): User | null {
  if (conversation.type !== 'direct') return null;
  return conversation.members.find((m) => m.user._id !== meId)?.user ?? null;
}

export function conversationTitle(conversation: Conversation, meId: string): string {
  if (conversation.type === 'group') return conversation.name ?? 'Group';
  return otherMember(conversation, meId)?.name ?? 'Unknown user';
}

export function conversationImage(conversation: Conversation, meId: string): string | null {
  if (conversation.type === 'group') return conversation.image;
  return otherMember(conversation, meId)?.avatar ?? null;
}

export function otherMemberIds(conversation: Conversation, meId: string): string[] {
  return conversation.members.map((m) => m.user._id).filter((id) => id !== meId);
}

/** One-line text for a message (conversation list, notifications, reply quotes). */
export function messageText(message: Pick<Message, 'type' | 'content' | 'attachment' | 'deletedAt'>): string {
  if (message.deletedAt) return 'This message was deleted';
  if (message.type === 'image') return `📷 ${message.content || 'Photo'}`;
  if (message.type === 'file') return `📎 ${message.attachment?.name ?? 'File'}`;
  return message.content;
}

export function messagePreview(message: Message | null, meId: string, isGroup: boolean): string {
  if (!message) return '';
  if (message.type === 'system') return message.content;
  const mine = message.sender._id === meId;
  if (message.deletedAt) return mine ? 'You deleted this message' : 'This message was deleted';
  // Your own messages show read-receipt ticks instead of a "You:" prefix.
  const prefix = !mine && isGroup ? `${firstName(message.sender.name)}: ` : '';
  return prefix + messageText(message);
}

/** "typing…" for 1:1 chats, "Ali is typing…" style for groups. */
export function typingLabel(names: string[], isGroup: boolean): string | null {
  if (names.length === 0) return null;
  if (!isGroup) return 'typing…';
  const [a, b] = names.map(firstName);
  if (names.length === 1) return `${a} is typing…`;
  if (names.length === 2) return `${a} and ${b} are typing…`;
  return 'Several people are typing…';
}
