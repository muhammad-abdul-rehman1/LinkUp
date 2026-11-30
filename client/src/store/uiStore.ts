import { create } from 'zustand';
import { applyTheme, currentTheme, type Theme } from '../lib/theme';

interface UIState {
  /** The chat currently open on screen (null on the list screen). */
  activeConversationId: string | null;
  /** Socket.IO connection state, for the "Connecting…" banner. */
  connected: boolean;
  theme: Theme;
  setActiveConversation: (id: string | null) => void;
  setConnected: (connected: boolean) => void;
  toggleTheme: () => void;
}

export const useUI = create<UIState>((set, get) => ({
  activeConversationId: null,
  connected: false,
  theme: currentTheme(),
  setActiveConversation: (activeConversationId) => set({ activeConversationId }),
  setConnected: (connected) => set({ connected }),
  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    set({ theme });
  },
}));
