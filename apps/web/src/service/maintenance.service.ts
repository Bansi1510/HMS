import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const maintenanceService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/maintenance${qs({ ...p })}`),
  summary: (p: Q) => api<any>(`/maintenance/summary${qs({ ...p })}`),
  create: (body: Q) => api<any>('/maintenance', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/maintenance/${a.id}`, { method: 'PATCH', body: a.body }),
  approve: (a: { id: string; body: Q }) => api(`/maintenance/${a.id}/approve`, { body: a.body }),
  start: (id: string) => api(`/maintenance/${id}/start`, { body: {} }),
  complete: (a: { id: string; body: Q }) => api(`/maintenance/${a.id}/complete`, { body: a.body }),
  remove: (id: string) => api(`/maintenance/${id}`, { method: 'DELETE' }),
  staff: (hostelId: string) =>
    api<{ rows: any[] }>(`/staff${qs({ hostelId, status: 'active', limit: 100 })}`),
  rooms: (hostelId: string) => api<{ rows: any[] }>(`/rooms${qs({ hostelId, limit: 100 })}`),
  complaints: (hostelId: string) =>
    api<{ rows: any[] }>(`/complaints${qs({ hostelId, limit: 100 })}`),
};
