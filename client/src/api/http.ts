import axios from 'axios';

const TOKEN_KEY = 'chat.token';

export function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable (private mode): the session just won't survive a reload */
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export const http = axios.create({ baseURL: '/api', timeout: 30_000 });

http.interceptors.request.use((config) => {
  const token = readToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let onUnauthorized: (() => void) | null = null;

/** Called when any request (other than login/register) gets a 401. */
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? '';
      // Auth endpoints answer 401 for bad credentials, which isn't an expired session.
      if (!url.startsWith('/auth/') || url === '/auth/me') onUnauthorized?.();
    }
    return Promise.reject(error);
  },
);

/** Turns an API/network error into a message that is fine to show in a toast. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown } | undefined;
    if (typeof data?.message === 'string') return data.message;
    if (!error.response) return 'Cannot reach the server. Check your connection.';
  }
  return fallback;
}

/** The server's machine-readable error code, e.g. "EMAIL_NOT_VERIFIED". */
export function errorCode(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const code = (error.response?.data as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

export function errorDetails<T>(error: unknown): T | undefined {
  return axios.isAxiosError(error) ? ((error.response?.data as { details?: T } | undefined)?.details ?? undefined) : undefined;
}

export function isStatus(error: unknown, status: number): boolean {
  return axios.isAxiosError(error) && error.response?.status === status;
}
