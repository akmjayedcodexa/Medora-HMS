import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import type { AuthResponse } from '../types';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

/**
 * Axios instance for all Medora API calls.
 *  - Access tokens live only in module memory (never localStorage).
 *  - The refresh token is an HttpOnly cookie managed by the browser.
 *  - On a 401 the client attempts one transparent refresh-and-retry.
 */
export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 25_000,
  headers: { 'X-Requested-With': 'medora-web' },
});

let accessToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let accountStatusHandler: (() => void) | null = null;
let forbiddenHandler: (() => void) | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

/** Called when the API rejects a signed-in account (blocked/rejected); the UI should clear the session. */
export function setAccountStatusHandler(handler: (() => void) | null): void {
  accountStatusHandler = handler;
}

/** Called when the server reports the user's role changed (403 INSUFFICIENT_ROLE). */
export function setForbiddenHandler(handler: (() => void) | null): void {
  forbiddenHandler = handler;
}

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let restoreInFlight: Promise<AuthResponse> | null = null;

/**
 * Restore a session from the HttpOnly refresh cookie (used on app start).
 * Concurrent callers (React StrictMode double effects, early API calls) share
 * one request so a rotating single-use refresh token is never consumed twice.
 */
export function restoreSession(): Promise<AuthResponse> {
  if (!restoreInFlight) {
    restoreInFlight = axios
      .post<{ success: boolean; data: AuthResponse }>(
        `${API_BASE_URL}/auth/refresh`,
        {},
        { withCredentials: true, headers: { 'X-Requested-With': 'medora-web' }, timeout: 15_000 },
      )
      .then((response) => {
        setAccessToken(response.data.data.accessToken);
        return response.data.data;
      })
      .finally(() => {
        restoreInFlight = null;
      });
  }
  return restoreInFlight;
}

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = restoreSession()
      .then((session) => session.accessToken)
      .catch(() => {
        setAccessToken(null);
        return null;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    const isAuthEndpoint = Boolean(original?.url?.includes('/auth/'));
    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      const token = await refreshAccessToken();
      if (token) {
        original.headers = original.headers ?? {};
        (original.headers as Record<string, string>).Authorization = `Bearer ${token}`;
        return api(original);
      }
      sessionExpiredHandler?.();
    } else if (error.response?.status === 403 && original && !isAuthEndpoint) {
      const code = (error.response.data as { error?: { code?: string } } | undefined)?.error?.code;
      if (
        code === 'ACCOUNT_BLOCKED' ||
        code === 'ACCOUNT_PENDING' ||
        code === 'ACCOUNT_REJECTED' ||
        code === 'PASSWORD_CHANGE_REQUIRED' ||
        code === 'MFA_ENROLLMENT_REQUIRED' ||
        code === 'MFA_REQUIRED' ||
        code === 'SESSION_INVALIDATED'
      ) {
        setAccessToken(null);
        accountStatusHandler?.();
      } else if (code === 'INSUFFICIENT_ROLE') {
        forbiddenHandler?.();
      }
    }
    return Promise.reject(error);
  },
);
