import { conversationsApi } from '../api/endpoints';
import { setUnread } from './cache';
import { queryClient } from './queryClient';
import { getSocket } from './socket';

const timers = new Map<string, number>();

/**
 * Clears the badge immediately and tells the server (debounced, so a burst
 * of incoming messages results in one "read" event).
 */
export function markConversationRead(conversationId: string): void {
  setUnread(queryClient, conversationId, 0);
  window.clearTimeout(timers.get(conversationId));
  timers.set(
    conversationId,
    window.setTimeout(() => {
      timers.delete(conversationId);
      const socket = getSocket();
      if (socket?.connected) socket.emit('conversation:read', { conversationId });
      else conversationsApi.markRead(conversationId).catch(() => undefined);
    }, 300),
  );
}
