/**
 * Online presence, kept in memory: userId → number of open sockets
 * (a user with two tabs open has 2). A user is online while the count is > 0.
 *
 * In-memory state only works for a single server process. To run several
 * instances, move this to Redis and use the Socket.IO Redis adapter.
 */
const connections = new Map<string, number>();

/** Returns true if this connection made the user go from offline → online. */
export function addConnection(userId: string): boolean {
  const count = (connections.get(userId) ?? 0) + 1;
  connections.set(userId, count);
  return count === 1;
}

/** Returns true if this disconnection made the user go offline. */
export function removeConnection(userId: string): boolean {
  const count = (connections.get(userId) ?? 1) - 1;
  if (count <= 0) {
    connections.delete(userId);
    return true;
  }
  connections.set(userId, count);
  return false;
}

export function isOnline(userId: string): boolean {
  return connections.has(userId);
}
