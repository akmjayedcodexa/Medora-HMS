import { api } from './api';
import type { AuthResponse, UserPublic, ListResult, ActivityLog, NotificationItem, GlobalSearchResults, PageMeta } from '../types';

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export const authApi = {
  async register(payload: RegisterPayload) {
    const { data } = await api.post('/auth/register', payload);
    return data.data as { id: number; fullName: string; email: string; status: string };
  },
  async login(email: string, password: string) {
    const { data } = await api.post('/auth/login', { email, password });
    return data.data as AuthResponse;
  },
  async logout() {
    await api.post('/auth/logout');
  },
  async me() {
    const { data } = await api.get('/auth/me');
    return data.data as UserPublic;
  },
};

export const profileApi = {
  async get() {
    const { data } = await api.get('/profile');
    return data.data as UserPublic;
  },
  async update(payload: { fullName: string; email: string }) {
    const { data } = await api.put('/profile', payload);
    return data.data as UserPublic;
  },
  async changePassword(payload: { currentPassword: string; newPassword: string; confirmPassword: string }) {
    const { data } = await api.patch('/profile/password', payload);
    return data.data as { message: string };
  },
};

export const usersApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/users', { params });
    return { data: data.data as UserPublic[], meta: data.meta } as ListResult<UserPublic> & {
      meta: PageMeta & { counts: Record<string, number> };
    };
  },
  async create(payload: { fullName: string; email: string; role: 'admin' | 'staff'; password?: string }) {
    const { data } = await api.post('/users', payload);
    return data.data as { user: UserPublic; temporaryPassword?: string };
  },
  async update(id: number, payload: { fullName: string; email: string; role: 'admin' | 'staff' }) {
    const { data } = await api.put(`/users/${id}`, payload);
    return data.data as UserPublic;
  },
  async approve(id: number) {
    const { data } = await api.post(`/users/${id}/approve`);
    return data.data as UserPublic;
  },
  async reject(id: number) {
    const { data } = await api.post(`/users/${id}/reject`);
    return data.data as UserPublic;
  },
  async block(id: number) {
    const { data } = await api.post(`/users/${id}/block`);
    return data.data as UserPublic;
  },
  async unblock(id: number) {
    const { data } = await api.post(`/users/${id}/unblock`);
    return data.data as UserPublic;
  },
};

export const activityApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/activity-logs', { params });
    return {
      data: data.data as ActivityLog[],
      meta: data.meta as PageMeta & { facets: { actions: string[]; resourceTypes: string[] } },
    };
  },
};

export const notificationsApi = {
  async list(limit = 20) {
    const { data } = await api.get('/notifications', { params: { limit } });
    return { data: data.data as NotificationItem[], unreadCount: Number(data.meta?.unreadCount ?? 0) };
  },
  async markRead(id: number) {
    const { data } = await api.patch(`/notifications/${id}/read`);
    return data.data as NotificationItem;
  },
  async markAllRead() {
    const { data } = await api.post('/notifications/read-all');
    return data.data as { updated: number };
  },
};

export const searchApi = {
  async global(query: string) {
    const { data } = await api.get('/search', { params: { q: query } });
    return data.data as GlobalSearchResults;
  },
};
