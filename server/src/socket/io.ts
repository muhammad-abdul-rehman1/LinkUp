import type { Server } from 'socket.io';
import type { Types } from 'mongoose';

let ioInstance: Server | null = null;

export function setIO(io: Server): void {
  ioInstance = io;
}

/** The Socket.IO server, so REST controllers can push events after a write. */
export function getIO(): Server {
  if (!ioInstance) throw new Error('Socket.IO has not been initialised');
  return ioInstance;
}

type Id = string | Types.ObjectId;

/**
 * Room naming:
 *  - user:<id>  every socket (tab/device) of one user
 *  - conv:<id>  every socket of every member of one conversation
 */
export const rooms = {
  user: (id: Id) => `user:${String(id)}`,
  conv: (id: Id) => `conv:${String(id)}`,
};
