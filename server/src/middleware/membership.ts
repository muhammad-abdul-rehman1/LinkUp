import type { RequestHandler, Response } from 'express';
import { Conversation, type IConversation } from '../models/Conversation.js';
import { AppError } from '../utils/AppError.js';
import { idParamSchema } from '../validators/index.js';
import { authUser } from './auth.js';

/**
 * Loads conversation :id only if the current user is a member.
 * Non-members get 404 (not 403) so they can't probe which ids exist.
 */
export const requireMember: RequestHandler = async (req, res, next) => {
  const { id } = idParamSchema.parse(req.params);
  const user = authUser(req);
  const conversation = await Conversation.findOne({ _id: id, 'members.user': user._id }).lean<IConversation>();
  if (!conversation) throw new AppError(404, 'Conversation not found');
  res.locals.conversation = conversation;
  next();
};

/** Must run after requireMember. Allows only admins of a group chat. */
export const requireGroupAdmin: RequestHandler = (req, res, next) => {
  const conversation = currentConversation(res);
  if (conversation.type !== 'group') throw new AppError(400, 'This action is only available in group chats');
  if (!isAdmin(conversation, String(authUser(req)._id))) {
    throw new AppError(403, 'Only group admins can do that');
  }
  next();
};

export function currentConversation(res: Response): IConversation {
  const conversation = res.locals.conversation;
  if (!conversation) throw new AppError(500, 'Conversation was not loaded');
  return conversation;
}

export function isAdmin(conversation: IConversation, userId: string): boolean {
  return conversation.members.some((m) => String(m.user) === userId && m.role === 'admin');
}
