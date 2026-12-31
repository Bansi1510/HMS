import { api, qs } from '../lib/api';

export const messMenuService = {
  get: (hostelId: string) => api<any>(`/mess/menu${qs({ hostelId })}`),
  save: (body: Record<string, unknown>) => api<any>('/mess/menu', { method: 'PUT', body }),
};
