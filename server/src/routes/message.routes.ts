import { Router } from 'express';
import { deleteMessage, editMessage } from '../controllers/message.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { messageLimiter } from '../middleware/rateLimit.js';

export const messageRoutes = Router();

messageRoutes.use(requireAuth);
messageRoutes.patch('/:id', messageLimiter, editMessage);
messageRoutes.delete('/:id', messageLimiter, deleteMessage);
