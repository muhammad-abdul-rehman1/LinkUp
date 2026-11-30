import { Router } from 'express';
import { getUser, searchUsers, updateMe } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';

export const userRoutes = Router();

userRoutes.use(requireAuth);
userRoutes.get('/search', searchUsers);
userRoutes.patch('/me', uploadImage.single('avatar'), updateMe);
userRoutes.get('/:id', getUser);
