import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const shiftService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/staff/shifts${qs({ ...p })}`),
  create: (body: Q) => api('/staff/shifts', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/staff/shifts/${a.id}`, { method: 'PATCH', body: a.body }),
  remove: (id: string) => api(`/staff/shifts/${id}`, { method: 'DELETE' }),
};
