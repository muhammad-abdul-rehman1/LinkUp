import { Schema, model, type Types } from 'mongoose';

export type MessageType = 'text' | 'image' | 'file' | 'system';

export interface IReceipt {
  user: Types.ObjectId;
  at: Date;
}

export interface IAttachment {
  url: string;
  name: string;
  size: number;
  mimeType: string;
}

export interface IMessage {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  sender: Types.ObjectId;
  type: MessageType;
  content: string;
  attachment: IAttachment | null;
  replyTo: Types.ObjectId | null;
  deliveredTo: IReceipt[];
  seenBy: IReceipt[];
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const receiptSchema = new Schema<IReceipt>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const attachmentSchema = new Schema<IAttachment>(
  {
    url: { type: String, required: true },
    name: { type: String, required: true },
    size: { type: Number, required: true },
    mimeType: { type: String, required: true },
  },
  { _id: false },
);

const messageSchema = new Schema<IMessage>(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['text', 'image', 'file', 'system'], default: 'text' },
    content: { type: String, default: '', maxlength: 4000 },
    attachment: { type: attachmentSchema, default: null },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    deliveredTo: { type: [receiptSchema], default: [] },
    seenBy: { type: [receiptSchema], default: [] },
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: { versionKey: false } },
);

// Cursor pagination: newest-first within a conversation.
messageSchema.index({ conversation: 1, _id: -1 });

export const Message = model<IMessage>('Message', messageSchema);
