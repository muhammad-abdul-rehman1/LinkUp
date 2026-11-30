import { Router } from 'express';
import {
  addMembers,
  createDirect,
  createGroup,
  getConversation,
  listConversations,
  markRead,
  removeMember,
  updateGroup,
} from '../controllers/conversation.controller.js';
import { listMessages, sendMessage } from '../controllers/message.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireGroupAdmin, requireMember } from '../middleware/membership.js';
import { messageLimiter } from '../middleware/rateLimit.js';
import { uploadAttachment, uploadImage } from '../middleware/upload.js';

export const conversationRoutes = Router();

conversationRoutes.use(requireAuth);

conversationRoutes.get('/', listConversations);
conversationRoutes.post('/direct', createDirect);
conversationRoutes.post('/group', createGroup);

// Membership (and admin rights) are checked *before* multer stores any upload.
conversationRoutes.get('/:id', requireMember, getConversation);
conversationRoutes.patch('/:id', requireMember, requireGroupAdmin, uploadImage.single('image'), updateGroup);
conversationRoutes.post('/:id/members', requireMember, requireGroupAdmin, addMembers);
conversationRoutes.delete('/:id/members/:userId', requireMember, removeMember);
conversationRoutes.post('/:id/read', requireMember, markRead);

conversationRoutes.get('/:id/messages', requireMember, listMessages);
conversationRoutes.post('/:id/messages', messageLimiter, requireMember, uploadAttachment.single('file'), sendMessage);
