import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const vendorService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/vendors${qs({ ...p })}`),
  create: (body: Q) => api<any>('/vendors', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/vendors/${a.id}`, { method: 'PATCH', body: a.body }),
  remove: (id: string) => api(`/vendors/${id}`, { method: 'DELETE' }),
};
