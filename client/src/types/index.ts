export interface User {
  _id: string;
  name: string;
  email: string;
  avatar: string | null;
  lastSeen: string | null;
  isOnline?: boolean;
  createdAt?: string;
}

export interface Receipt {
  user: string;
  at: string;
}

export interface Attachment {
  url: string;
  name: string;
  size: number;
  mimeType: string;
}

export type MessageType = 'text' | 'image' | 'file' | 'system';

export interface MessageSender {
  _id: string;
  name: string;
  avatar?: string | null;
}

export interface ReplyPreview {
  _id: string;
  content: string;
  type: MessageType;
  attachment: Attachment | null;
  sender: MessageSender | null;
  deletedAt: string | null;
}

export interface Message {
  _id: string;
  conversation: string;
  sender: MessageSender;
  type: MessageType;
  content: string;
  attachment: Attachment | null;
  replyTo: ReplyPreview | null;
  deliveredTo: Receipt[];
  seenBy: Receipt[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;

  // Client-only fields for optimistic messages
  clientId?: string;
  pending?: boolean;
}

export interface Member {
  user: User;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface Conversation {
  _id: string;
  type: 'direct' | 'group';
  name: string | null;
  image: string | null;
  createdBy: string;
  members: Member[];
  lastMessage: Message | null;
  lastMessageAt: string;
  createdAt: string;
  unreadCount: number;
}

export interface MessagesPage {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface ReceiptEvent {
  conversationId: string;
  userId: string;
  kind: 'delivered' | 'seen';
  upTo: string;
}
