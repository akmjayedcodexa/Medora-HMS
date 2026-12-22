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
  async uploadPhoto(photo: File) {
    const form = new FormData();
    form.append('photo', photo, photo.name);
    const { data } = await api.put('/profile/photo', form);
    return data.data as UserPublic;
  },
  async removePhoto() {
    const { data } = await api.delete('/profile/photo');
    return data.data as UserPublic;
  },
  async changePassword(payload: { currentPassword: string; newPassword: string; confirmPassword: string }) {
    const { data } = await api.patch('/profile/password', payload);
    return data.data as { message: string };
  },
};

export interface UserCreatePayload {
  fullName: string;
  email: string;
  role: 'admin' | 'staff' | 'doctor';
  password?: string;
  doctorId?: number;
}
export interface UserUpdatePayload {
  fullName: string;
  email: string;
  role: 'admin' | 'staff' | 'doctor';
}
export interface UserPhotoOptions {
  photo?: File | null;
  removePhoto?: boolean;
}
function userFormData(payload: Record<string, unknown>, options: UserPhotoOptions = {}): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }
  if (options.photo) form.append('photo', options.photo, options.photo.name);
  if (options.removePhoto) form.append('removePhoto', 'true');
  return form;
}

export const usersApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/users', { params });
    return { data: data.data as UserPublic[], meta: data.meta } as ListResult<UserPublic> & {
      meta: PageMeta & { counts: Record<string, number> };
    };
  },
  async create(payload: UserCreatePayload, options: UserPhotoOptions = {}) {
    const body = options.photo ? userFormData({ ...payload }, options) : payload;
    const { data } = await api.post('/users', body);
    return data.data as { user: UserPublic; temporaryPassword?: string };
  },
  async update(id: number, payload: UserUpdatePayload, options: UserPhotoOptions = {}) {
    const body = options.photo || options.removePhoto ? userFormData({ ...payload }, options) : payload;
    const { data } = await api.put(`/users/${id}`, body);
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
