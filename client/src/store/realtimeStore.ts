import { useMemo } from 'react';
import { create } from 'zustand';
import type { User } from '../types';

// ── Presence ────────────────────────────────────────────

interface PresenceEntry {
  isOnline: boolean;
  lastSeen: string | null;
}

interface PresenceState {
  presence: Record<string, PresenceEntry>;
  setPresence: (userId: string, entry: PresenceEntry) => void;
  reset: () => void;
}

export const usePresenceStore = create<PresenceState>((set) => ({
  presence: {},
  setPresence: (userId, entry) => set((s) => ({ presence: { ...s.presence, [userId]: entry } })),
  reset: () => set({ presence: {} }),
}));

/** Live online/last-seen: socket updates win over the value fetched with the user. */
export function usePresence(user: Pick<User, '_id' | 'isOnline' | 'lastSeen'> | null | undefined): PresenceEntry {
  const live = usePresenceStore((s) => (user ? s.presence[user._id] : undefined));
  if (!user) return { isOnline: false, lastSeen: null };
  return live ?? { isOnline: Boolean(user.isOnline), lastSeen: user.lastSeen };
}

// ── Typing ──────────────────────────────────────────────

/** conversationId → userId → name */
type TypingMap = Record<string, Record<string, string>>;

interface TypingState {
  typing: TypingMap;
  setTyping: (conversationId: string, userId: string, name: string, isTyping: boolean) => void;
}

// If a "stop" event is lost (tab closed, network drop) the indicator expires by itself.
const TYPING_TIMEOUT_MS = 6000;
const timers = new Map<string, number>();

export const useTypingStore = create<TypingState>((set) => ({
  typing: {},
  setTyping: (conversationId, userId, name, isTyping) => {
    const key = `${conversationId}:${userId}`;
    window.clearTimeout(timers.get(key));
    timers.delete(key);
    if (isTyping) {
      timers.set(
        key,
        window.setTimeout(() => useTypingStore.getState().setTyping(conversationId, userId, name, false), TYPING_TIMEOUT_MS),
      );
    }

    set((state) => {
      const current = state.typing[conversationId] ?? {};
      if (isTyping ? current[userId] === name : !(userId in current)) return state;
      const next = { ...current };
      if (isTyping) next[userId] = name;
      else delete next[userId];
      return { typing: { ...state.typing, [conversationId]: next } };
    });
  },
}));

const NOBODY: Record<string, string> = {};

export function useTypingNames(conversationId: string): string[] {
  const map = useTypingStore((s) => s.typing[conversationId] ?? NOBODY);
  return useMemo(() => Object.values(map), [map]);
}
