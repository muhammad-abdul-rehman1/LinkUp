import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { UPLOAD_DIR } from './config/paths.js';
import { errorHandler } from './middleware/errorHandler.js';
import { IMAGE_EXTENSIONS } from './middleware/upload.js';
import { authRoutes } from './routes/auth.routes.js';
import { conversationRoutes } from './routes/conversation.routes.js';
import { messageRoutes } from './routes/message.routes.js';
import { userRoutes } from './routes/user.routes.js';
import { AppError } from './utils/AppError.js';

export function createApp() {
  const app = express();

  // Trust X-Forwarded-For only from a proxy on this machine (the Vite dev proxy),
  // so rate limits see each client's real IP instead of 127.0.0.1.
  app.set('trust proxy', 'loopback');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.CLIENT_ORIGINS }));
  app.use(express.json({ limit: '100kb' }));

  app.use(
    '/uploads',
    express.static(UPLOAD_DIR, {
      index: false,
      dotfiles: 'deny',
      maxAge: '7d',
      setHeaders(res, filePath) {
        // Images display inline; every other file type is forced to download.
        if (!IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
          res.setHeader('Content-Disposition', 'attachment');
        }
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/messages', messageRoutes);

  app.use('/api', () => {
    throw new AppError(404, 'Route not found');
  });
  app.use(errorHandler);

  return app;
}
