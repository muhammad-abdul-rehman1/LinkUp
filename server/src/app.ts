import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { SERVER_ROOT, UPLOAD_DIR } from './config/paths.js';
import { errorHandler } from './middleware/errorHandler.js';
import { IMAGE_EXTENSIONS } from './middleware/upload.js';
import { authRoutes } from './routes/auth.routes.js';
import { conversationRoutes } from './routes/conversation.routes.js';
import { messageRoutes } from './routes/message.routes.js';
import { userRoutes } from './routes/user.routes.js';
import { AppError } from './utils/AppError.js';

/** The built React app. In production Express serves it, so API and UI share one origin. */
const CLIENT_DIST = path.join(SERVER_ROOT, '..', 'client', 'dist');

const GOOGLE_GSI = 'https://accounts.google.com/gsi/';

export function createApp() {
  const app = express();
  const serveClient = env.NODE_ENV === 'production' && fs.existsSync(path.join(CLIENT_DIST, 'index.html'));

  // How many reverse proxies sit in front of us (Vite in dev, the host's load balancer
  // in production), so rate limits see each client's real IP.
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Google sign-in opens a popup that must be able to message this window.
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", `${GOOGLE_GSI}client`],
          // 'unsafe-inline' styles: React style attributes and the emoji picker's injected CSS
          styleSrc: ["'self'", "'unsafe-inline'", `${GOOGLE_GSI}style`],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://*.googleusercontent.com'],
          connectSrc: ["'self'", GOOGLE_GSI, ...env.CLIENT_ORIGINS.map((o) => o.replace(/^http/, 'ws'))],
          frameSrc: [GOOGLE_GSI],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
        },
      },
    }),
  );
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

  if (serveClient) {
    // Hashed assets can be cached forever; index.html must always be revalidated.
    app.use(
      express.static(CLIENT_DIST, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    // Client-side routes (/login, /c/:id, …) all load the SPA.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/socket.io') || req.path.startsWith('/uploads')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
