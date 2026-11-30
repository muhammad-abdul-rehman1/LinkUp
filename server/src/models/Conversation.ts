import { Schema, model, type Types } from 'mongoose';

export type MemberRole = 'admin' | 'member';

export interface IMember {
  user: Types.ObjectId;
  role: MemberRole;
  joinedAt: Date;
  lastReadAt: Date;
  unreadCount: number;
}

export interface IConversation {
  _id: Types.ObjectId;
  type: 'direct' | 'group';
  members: IMember[];
  name: string | null;
  image: string | null;
  createdBy: Types.ObjectId;
  /** "smallerId_largerId" for direct chats, so a pair can only ever have one chat. */
  directKey?: string;
  lastMessage: Types.ObjectId | null;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const memberSchema = new Schema<IMember>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
    lastReadAt: { type: Date, default: Date.now },
    unreadCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const conversationSchema = new Schema<IConversation>(
  {
    type: { type: String, enum: ['direct', 'group'], required: true },
    members: { type: [memberSchema], default: [] },
    name: { type: String, trim: true, maxlength: 60, default: null },
    image: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    directKey: { type: String },
    lastMessage: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    // Separate from updatedAt so renaming a group doesn't move it to the top of the list.
    lastMessageAt: { type: Date, default: Date.now },
  },
  { timestamps: true, toJSON: { versionKey: false } },
);

conversationSchema.index({ 'members.user': 1, lastMessageAt: -1 });
conversationSchema.index(
  { directKey: 1 },
  { unique: true, partialFilterExpression: { directKey: { $type: 'string' } } },
);

export function directKeyFor(a: string, b: string): string {
  return [a, b].sort().join('_');
}

export const Conversation = model<IConversation>('Conversation', conversationSchema);
