import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { User } from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { conversationIdsFor } from '../services/conversation.service.js';
import { markConversationRead, markDelivered, markPendingDelivered } from '../services/message.service.js';
import { AppError } from '../utils/AppError.js';
import { conversationPayload, deliveredPayload } from '../validators/index.js';
import { rooms, setIO } from './io.js';
import { addConnection, removeConnection } from './presence.js';

interface SocketData {
  userId: string;
  userName: string;
  jti: string;
}

const EVENTS_PER_WINDOW = 60;
const WINDOW_MS = 10_000;

/** Wraps an async handler so a bad payload or DB error can never crash the process. */
function safe<A extends unknown[]>(handler: (...args: A) => Promise<void>) {
  return (...args: A) => {
    handler(...args).catch((err: unknown) => {
      if (err instanceof ZodError || err instanceof AppError) return; // bad input: ignore
      console.error('Socket handler error:', err);
    });
  };
}

export function initSocket(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: env.CLIENT_ORIGINS },
    maxHttpBufferSize: 100_000, // messages go over REST; socket payloads are tiny
  });
  setIO(io);

  // Same JWT check as the REST API, done once during the handshake.
  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) throw new AppError(401, 'Unauthorized');
      const { user, claims } = await authenticate(token);
      const data: SocketData = { userId: String(user._id), userName: user.name, jti: claims.jti };
      socket.data = data;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => onConnection(io, socket));
  return io;
}

function onConnection(io: Server, socket: Socket): void {
  const { userId, userName } = socket.data as SocketData;
  // Counted synchronously so a very quick disconnect can't leave a "ghost" online user.
  const cameOnline = addConnection(userId);

  // Basic flood protection: events over the limit are dropped (next() not called).
  let windowStart = Date.now();
  let eventCount = 0;
  socket.use((_packet, next) => {
    const now = Date.now();
    if (now - windowStart > WINDOW_MS) {
      windowStart = now;
      eventCount = 0;
    }
    if (++eventCount <= EVENTS_PER_WINDOW) next();
  });

  const relayTyping = (payload: unknown, isTyping: boolean) => {
    const parsed = conversationPayload.safeParse(payload);
    if (!parsed.success) return;
    const room = rooms.conv(parsed.data.conversationId);
    if (!socket.rooms.has(room)) return; // only members are in the room
    socket.to(room).emit('typing', {
      conversationId: parsed.data.conversationId,
      user: { _id: userId, name: userName },
      isTyping,
    });
  };

  socket.on('typing:start', (payload) => relayTyping(payload, true));
  socket.on('typing:stop', (payload) => relayTyping(payload, false));

  socket.on(
    'message:delivered',
    safe(async (payload: unknown) => {
      const { conversationId, messageId } = deliveredPayload.parse(payload);
      if (!(await Conversation.exists({ _id: conversationId, 'members.user': userId }))) return;
      const message = await Message.findOne({ _id: messageId, conversation: conversationId }, { createdAt: 1 }).lean();
      if (message) await markDelivered(userId, conversationId, message.createdAt);
    }),
  );

  socket.on(
    'conversation:read',
    safe(async (payload: unknown) => {
      const { conversationId } = conversationPayload.parse(payload);
      await markConversationRead(userId, conversationId);
    }),
  );

  socket.on(
    'disconnect',
    safe(async () => {
      if (!removeConnection(userId)) return; // other tabs are still open
      const lastSeen = new Date();
      await User.updateOne({ _id: userId }, { lastSeen });
      const conversationIds = await conversationIdsFor(userId);
      if (conversationIds.length > 0) {
        io.to(conversationIds.map(rooms.conv)).emit('presence:update', { userId, isOnline: false, lastSeen });
      }
    }),
  );

  // Join rooms, announce presence, and mark messages received while offline as delivered.
  safe(async () => {
    const conversationIds = await conversationIdsFor(userId);
    await socket.join([rooms.user(userId), ...conversationIds.map(rooms.conv)]);
    if (cameOnline && conversationIds.length > 0) {
      socket.to(conversationIds.map(rooms.conv)).emit('presence:update', { userId, isOnline: true, lastSeen: null });
    }
    await markPendingDelivered(userId, conversationIds);
  })();
}
