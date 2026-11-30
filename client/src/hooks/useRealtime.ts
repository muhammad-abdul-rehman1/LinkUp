import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  applyNewMessageToList,
  applyReceipt,
  getConversation,
  keys,
  patchMessage,
  removeConversation,
  setUnread,
  upsertConversation,
  upsertMessage,
} from '../lib/cache';
import { conversationTitle, messageText } from '../lib/conversation';
import { showNotification } from '../lib/notifications';
import { markConversationRead } from '../lib/readReceipts';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { useAuth } from '../store/authStore';
import { usePresenceStore, useTypingStore } from '../store/realtimeStore';
import { useUI } from '../store/uiStore';
import type { Conversation, Message, ReceiptEvent } from '../types';

const isViewing = (conversationId: string) =>
  useUI.getState().activeConversationId === conversationId && document.visibilityState === 'visible';

/** Opens the socket for the logged-in user and applies every server event to local state. */
export function useRealtime(): void {
  const token = useAuth((s) => s.token);
  const meId = useAuth((s) => s.user?._id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    if (!token || !meId) return;
    const socket = connectSocket(token);
    const { setConnected } = useUI.getState();
    let connectedBefore = false;

    socket.on('connect', () => {
      setConnected(true);
      // After a reconnect, refetch to fill in anything missed while offline.
      if (connectedBefore) {
        usePresenceStore.getState().reset();
        void qc.invalidateQueries({ queryKey: keys.conversations });
        void qc.invalidateQueries({ queryKey: ['messages'] });
      }
      connectedBefore = true;
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      setConnected(false);
      if (err.message === 'Unauthorized') useAuth.getState().expireSession();
    });

    socket.on('message:new', ({ message, clientId }: { message: Message; clientId: string | null }) => {
      const mine = message.sender._id === meId;
      const viewing = isViewing(message.conversation);

      upsertMessage(qc, message, mine ? clientId : null);
      const countAsUnread = !mine && message.type !== 'system' && !viewing;
      if (!applyNewMessageToList(qc, message, countAsUnread)) {
        void qc.invalidateQueries({ queryKey: keys.conversations }); // a chat we haven't loaded yet
      }
      if (mine || message.type === 'system') return;

      useTypingStore.getState().setTyping(message.conversation, message.sender._id, message.sender.name, false);
      socket.emit('message:delivered', { conversationId: message.conversation, messageId: message._id });

      if (viewing) {
        markConversationRead(message.conversation);
      } else {
        const conversation = getConversation(qc, message.conversation);
        const title =
          conversation?.type === 'group'
            ? `${message.sender.name} @ ${conversationTitle(conversation, meId)}`
            : message.sender.name;
        showNotification(title, messageText(message), {
          tag: message.conversation,
          icon: message.sender.avatar ?? undefined,
          onClick: () => navigateRef.current(`/c/${message.conversation}`),
        });
      }
    });

    socket.on('message:updated', ({ message }: { message: Message }) => patchMessage(qc, message));
    socket.on('message:status', (event: ReceiptEvent) => applyReceipt(qc, event));

    socket.on(
      'typing',
      ({ conversationId, user, isTyping }: { conversationId: string; user: { _id: string; name: string }; isTyping: boolean }) => {
        if (user._id !== meId) useTypingStore.getState().setTyping(conversationId, user._id, user.name, isTyping);
      },
    );

    socket.on('presence:update', ({ userId, isOnline, lastSeen }: { userId: string; isOnline: boolean; lastSeen: string | null }) => {
      usePresenceStore.getState().setPresence(userId, { isOnline, lastSeen });
    });

    socket.on('conversation:new', (conversation: Conversation) => upsertConversation(qc, conversation));
    socket.on('conversation:updated', (conversation: Conversation) => upsertConversation(qc, conversation));
    socket.on('conversation:read', ({ conversationId }: { conversationId: string }) => setUnread(qc, conversationId, 0));
    socket.on(
      'conversation:removed',
      ({ conversationId, name, reason }: { conversationId: string; name: string | null; reason: 'left' | 'removed' }) => {
        removeConversation(qc, conversationId);
        if (reason === 'removed') toast(`You were removed from "${name ?? 'a group'}"`);
        if (useUI.getState().activeConversationId === conversationId) navigateRef.current('/', { replace: true });
      },
    );

    return () => {
      disconnectSocket();
      setConnected(false);
    };
  }, [token, meId, qc]);

  // Coming back to the tab counts as reading the chat that's open.
  useEffect(() => {
    const onVisible = () => {
      const id = useUI.getState().activeConversationId;
      if (document.visibilityState === 'visible' && id && (getConversation(qc, id)?.unreadCount ?? 0) > 0) {
        markConversationRead(id);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [qc]);
}
