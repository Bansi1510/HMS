import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const staffService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/staff${qs({ ...p })}`),
  create: (body: Q) => api('/staff', { body }),
  update: (a: { id: string; body: Q }) => api(`/staff/${a.id}`, { method: 'PATCH', body: a.body }),
  remove: (id: string) => api(`/staff/${id}`, { method: 'DELETE' }),
};
