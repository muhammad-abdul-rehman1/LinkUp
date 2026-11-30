import { create } from 'zustand';
import toast from 'react-hot-toast';
import { authApi } from '../api/endpoints';
import { clearToken, isStatus, readToken, saveToken, setUnauthorizedHandler } from '../api/http';
import { queryClient } from '../lib/queryClient';
import { disconnectSocket } from '../lib/socket';
import type { User } from '../types';

type Status = 'checking' | 'authenticated' | 'guest' | 'offline';

interface AuthState {
  token: string | null;
  user: User | null;
  status: Status;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  /** Returns the email to verify and seconds until a new code can be requested. */
  register: (name: string, email: string, password: string) => Promise<{ email: string; retryAfter: number }>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  expireSession: () => void;
  setUser: (user: User) => void;
}

export const useAuth = create<AuthState>((set, get) => {
  const clearSession = () => {
    clearToken();
    disconnectSocket();
    queryClient.clear();
    set({ token: null, user: null, status: 'guest' });
  };

  const startSession = (token: string, user: User) => {
    saveToken(token);
    set({ token, user, status: 'authenticated' });
  };

  return {
    token: readToken(),
    user: null,
    status: 'checking',

    /** On page load: turn a stored token back into a logged-in user. */
    async bootstrap() {
      const token = get().token;
      if (!token) {
        set({ status: 'guest' });
        return;
      }
      set({ status: 'checking' });
      try {
        const user = await authApi.me();
        set({ user, status: 'authenticated' });
      } catch (error) {
        if (isStatus(error, 401)) clearSession();
        else set({ status: 'offline' }); // server unreachable: keep the token and offer a retry
      }
    },

    async login(email, password) {
      const { token, user } = await authApi.login(email, password);
      startSession(token, user);
    },

    async register(name, email, password) {
      const { email: pending, retryAfter } = await authApi.register(name, email, password);
      return { email: pending, retryAfter };
    },

    async verifyEmail(email, code) {
      const { token, user } = await authApi.verifyEmail(email, code);
      startSession(token, user);
    },

    async loginWithGoogle(credential) {
      const { token, user } = await authApi.google(credential);
      startSession(token, user);
    },

    async logout() {
      try {
        await authApi.logout(); // revokes the token on the server
      } catch {
        /* log out locally regardless */
      } finally {
        clearSession();
      }
    },

    expireSession() {
      if (get().status !== 'authenticated') return;
      clearSession();
      toast.error('Your session has expired. Please log in again.');
    },

    setUser(user) {
      set({ user });
    },
  };
});

setUnauthorizedHandler(() => useAuth.getState().expireSession());
