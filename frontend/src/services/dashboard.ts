import { api } from './api';
import type { DashboardData } from '../types';

export const dashboardApi = {
  async get(params: { range?: string; from?: string; to?: string }) {
    const { data } = await api.get('/dashboard', { params });
    return data.data as DashboardData;
  },
};
