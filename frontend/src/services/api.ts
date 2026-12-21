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

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

/** Restore a session from the HttpOnly refresh cookie (used on app start). */
export async function restoreSession(): Promise<AuthResponse> {
  const response = await axios.post<{ success: boolean; data: AuthResponse }>(
    `${API_BASE_URL}/auth/refresh`,
    {},
    { withCredentials: true, headers: { 'X-Requested-With': 'medora-web' }, timeout: 15_000 },
  );
  setAccessToken(response.data.data.accessToken);
  return response.data.data;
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
    }
    return Promise.reject(error);
  },
);
