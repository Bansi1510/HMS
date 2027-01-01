import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const assetService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/assets${qs({ ...p })}`),
  summary: (p: Q) => api<any>(`/assets/summary${qs({ ...p })}`),
  create: (body: Q) => api<any>('/assets', { body }),
  update: (a: { id: string; body: Q }) => api(`/assets/${a.id}`, { method: 'PATCH', body: a.body }),
  status: (a: { id: string; body: Q }) => api(`/assets/${a.id}/status`, { body: a.body }),
  history: (id: string) => api<any[]>(`/assets/${id}/history`),
  remove: (id: string) => api(`/assets/${id}`, { method: 'DELETE' }),
  rooms: (hostelId: string) => api<{ rows: any[] }>(`/rooms${qs({ hostelId, limit: 100 })}`),
  staff: (hostelId: string) =>
    api<{ rows: any[] }>(`/staff${qs({ hostelId, status: 'active', limit: 100 })}`),
  vendors: () => api<{ rows: any[] }>(`/vendors${qs({ active: 1, limit: 100 })}`),
};
