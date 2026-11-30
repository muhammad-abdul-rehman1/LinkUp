import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/** Opens the (single) Socket.IO connection, authenticated with the JWT. */
export function connectSocket(token: string): Socket {
  socket?.disconnect();
  // Same origin: in dev, Vite proxies /socket.io to the Express server.
  socket = io({ auth: { token }, reconnectionDelayMax: 5000 });
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
