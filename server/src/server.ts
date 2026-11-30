import fs from 'node:fs';
import http from 'node:http';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { UPLOAD_DIR } from './config/paths.js';
import { createApp } from './app.js';
import { initSocket } from './socket/index.js';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

async function main() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  await connectDB(env.MONGODB_URI);

  const server = http.createServer(createApp());
  const io = initSocket(server);

  server.listen(env.PORT, () => {
    console.log(`🚀 API and Socket.IO listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`\n${signal} received, shutting down…`);
    io.close(); // also closes the HTTP server
    mongoose.disconnect().finally(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('❌ Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
