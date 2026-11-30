import type { Conversation, Message, MessagesPage, User } from '../types';
import { http } from './http';

interface AuthResponse {
  token: string;
  user: User;
}

export interface AuthConfig {
  googleClientId: string | null;
  /** "console" in development: codes are printed in the server terminal instead of emailed. */
  emailDelivery: 'smtp' | 'console';
}

export const authApi = {
  config: () => http.get<AuthConfig>('/auth/config').then((r) => r.data),
  login: (email: string, password: string) =>
    http.post<AuthResponse>('/auth/login', { email, password }).then((r) => r.data),
  /** Creates an unverified account and emails a code; no session yet. */
  register: (name: string, email: string, password: string) =>
    http
      .post<{ verificationRequired: true; email: string; retryAfter: number }>('/auth/register', { name, email, password })
      .then((r) => r.data),
  verifyEmail: (email: string, code: string) =>
    http.post<AuthResponse>('/auth/verify-email', { email, code }).then((r) => r.data),
  resendVerification: (email: string) =>
    http.post<{ message: string; retryAfter: number }>('/auth/resend-verification', { email }).then((r) => r.data),
  google: (credential: string) => http.post<AuthResponse>('/auth/google', { credential }).then((r) => r.data),
  logout: () => http.post('/auth/logout'),
  me: () => http.get<{ user: User }>('/auth/me').then((r) => r.data.user),
};

export const usersApi = {
  search: (q: string) => http.get<{ users: User[] }>('/users/search', { params: { q } }).then((r) => r.data.users),
  get: (id: string) => http.get<{ user: User }>(`/users/${id}`).then((r) => r.data.user),
  /** `name` and/or `avatar` (image file). */
  updateMe: (data: { name?: string; avatar?: File }) => {
    const form = new FormData();
    if (data.name) form.append('name', data.name);
    if (data.avatar) form.append('avatar', data.avatar);
    return http.patch<{ user: User }>('/users/me', form).then((r) => r.data.user);
  },
};

export const conversationsApi = {
  list: () => http.get<{ conversations: Conversation[] }>('/conversations').then((r) => r.data.conversations),
  get: (id: string) => http.get<{ conversation: Conversation }>(`/conversations/${id}`).then((r) => r.data.conversation),
  createDirect: (userId: string) =>
    http.post<{ conversation: Conversation }>('/conversations/direct', { userId }).then((r) => r.data.conversation),
  createGroup: (name: string, memberIds: string[]) =>
    http.post<{ conversation: Conversation }>('/conversations/group', { name, memberIds }).then((r) => r.data.conversation),
  /** Admins only: `name` and/or `image`. */
  update: (id: string, data: { name?: string; image?: File }) => {
    const form = new FormData();
    if (data.name) form.append('name', data.name);
    if (data.image) form.append('image', data.image);
    return http.patch<{ conversation: Conversation }>(`/conversations/${id}`, form).then((r) => r.data.conversation);
  },
  addMembers: (id: string, userIds: string[]) =>
    http.post<{ conversation: Conversation }>(`/conversations/${id}/members`, { userIds }).then((r) => r.data.conversation),
  removeMember: (id: string, userId: string) => http.delete(`/conversations/${id}/members/${userId}`),
  markRead: (id: string) => http.post(`/conversations/${id}/read`),
};

export interface SendMessageInput {
  content: string;
  clientId: string;
  replyTo?: string;
  file?: File;
}

export const messagesApi = {
  list: (conversationId: string, before?: string) =>
    http
      .get<MessagesPage>(`/conversations/${conversationId}/messages`, { params: { before, limit: 30 } })
      .then((r) => r.data),
  send: (conversationId: string, input: SendMessageInput) => {
    const url = `/conversations/${conversationId}/messages`;
    if (!input.file) {
      return http.post<{ message: Message }>(url, input).then((r) => r.data.message);
    }
    const form = new FormData();
    form.append('content', input.content);
    form.append('clientId', input.clientId);
    if (input.replyTo) form.append('replyTo', input.replyTo);
    form.append('file', input.file);
    return http.post<{ message: Message }>(url, form, { timeout: 120_000 }).then((r) => r.data.message);
  },
  edit: (id: string, content: string) =>
    http.patch<{ message: Message }>(`/messages/${id}`, { content }).then((r) => r.data.message),
  remove: (id: string) => http.delete<{ message: Message }>(`/messages/${id}`).then((r) => r.data.message),
};
