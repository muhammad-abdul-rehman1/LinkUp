import { Router } from 'express';
import {
  authConfig,
  googleLogin,
  login,
  logout,
  me,
  register,
  resendVerification,
  verifyEmail,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter, loginLimiter, resendLimiter, verifyLimiter } from '../middleware/rateLimit.js';

export const authRoutes = Router();

authRoutes.get('/config', authConfig);
authRoutes.post('/register', authLimiter, register);
authRoutes.post('/verify-email', verifyLimiter, verifyEmail);
authRoutes.post('/resend-verification', resendLimiter, resendVerification);
authRoutes.post('/login', authLimiter, loginLimiter, login);
authRoutes.post('/google', authLimiter, googleLogin);
authRoutes.post('/logout', requireAuth, logout);
authRoutes.get('/me', requireAuth, me);
