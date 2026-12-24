import { api } from './api';
import type {
  AuthConfigResponse,
  AuthResponse,
  ListResult,
  ActivityLog,
  LoginResponse,
  MfaSetupResponse,
  NotificationItem,
  GlobalSearchResults,
  PageMeta,
  UserPublic,
} from '../types';

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export const authApi = {
  async getConfig() {
    const { data } = await api.get('/auth/config');
    return data.data as AuthConfigResponse;
  },
  async register(payload: RegisterPayload) {
    const { data } = await api.post('/auth/register', payload);
    return data.data as { id: number; fullName: string; email: string; status: string };
  },
  async login(email: string, password: string) {
    const { data } = await api.post('/auth/login', { email, password });
    return data.data as LoginResponse;
  },
  async verifyMfa(challengeToken: string, payload: { code?: string; recoveryCode?: string }) {
    const { data } = await api.post('/auth/mfa/verify', payload, {
      headers: { Authorization: `Bearer ${challengeToken}` },
    });
    return data.data as AuthResponse;
  },
  async startMfaEnrollment(enrollmentToken: string) {
    const { data } = await api.post('/auth/mfa/enrollment/start', {}, {
      headers: { Authorization: `Bearer ${enrollmentToken}` },
    });
    return data.data as MfaSetupResponse;
  },
  async completeMfaEnrollment(enrollmentToken: string, code: string) {
    const { data } = await api.post('/auth/mfa/enrollment/complete', { code }, {
      headers: { Authorization: `Bearer ${enrollmentToken}` },
    });
    return data.data as AuthResponse & { recoveryCodes: string[] };
  },
  async confirmEmailChange(token: string) {
    const { data } = await api.post('/auth/confirm-email-change', { token });
    return data.data as { email: string; message: string };
  },
  async changeRequiredPassword(payload: { currentPassword: string; newPassword: string; confirmPassword: string }) {
    const { data } = await api.post('/auth/change-required-password', payload);
    return data.data as { message: string };
  },
  async forgotPassword(email: string) {
    const { data } = await api.post('/auth/forgot-password', { email });
    return data.data as { message: string };
  },
  async resetPassword(payload: { token: string; newPassword: string; confirmPassword: string }) {
    const { data } = await api.post('/auth/reset-password', payload);
    return data.data as { message: string };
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
  async changePassword(payload: { currentPassword: string; newPassword: string; confirmPassword: string; mfaCode?: string }) {
    const { data } = await api.patch('/profile/password', payload);
    return data.data as { message: string };
  },
  async startMfaSetup(currentPassword: string) {
    const { data } = await api.post('/profile/mfa/setup', { currentPassword });
    return data.data as MfaSetupResponse;
  },
  async enableMfa(payload: { currentPassword: string; code: string }) {
    const { data } = await api.post('/profile/mfa/enable', payload);
    return data.data as { user: UserPublic; recoveryCodes: string[]; accessToken: string };
  },
  async requestEmailChange(payload: { newEmail: string; currentPassword: string; mfaCode?: string }) {
    const { data } = await api.post('/profile/email-change', payload);
    return data.data as { message: string };
  },
  async disableMfa(payload: { currentPassword: string; code: string }) {
    const { data } = await api.post('/profile/mfa/disable', payload);
    return data.data as { message: string };
  },
  async regenerateRecoveryCodes(payload: { currentPassword: string; code: string }) {
    const { data } = await api.post('/profile/mfa/recovery-codes', payload);
    return data.data as { recoveryCodes: string[] };
  },
  async revokeSessions() {
    const { data } = await api.post('/profile/sessions/revoke-all', {});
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
  currentPassword?: string;
  mfaCode?: string;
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
  async resetPassword(id: number, currentPassword: string, mfaCode?: string) {
    const { data } = await api.post(`/users/${id}/reset-password`, { currentPassword, mfaCode });
    return data.data as { user: UserPublic; temporaryPassword: string };
  },
  async resetMfa(id: number, currentPassword: string, mfaCode?: string) {
    const { data } = await api.post(`/users/${id}/mfa/reset`, { currentPassword, mfaCode });
    return data.data as UserPublic;
  },
  async changeEmail(id: number, payload: { newEmail: string; currentPassword: string; mfaCode?: string }) {
    const { data } = await api.post(`/users/${id}/email`, payload);
    return data.data as UserPublic;
  },
  async revokeSessions(id: number) {
    const { data } = await api.post(`/users/${id}/revoke-sessions`);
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
