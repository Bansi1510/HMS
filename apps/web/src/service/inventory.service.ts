import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const inventoryService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/inventory/items${qs({ ...p })}`),
  summary: (p: Q) => api<any>(`/inventory/items/summary${qs({ ...p })}`),
  create: (body: Q) => api<any>('/inventory/items', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/inventory/items/${a.id}`, { method: 'PATCH', body: a.body }),
  remove: (id: string) => api(`/inventory/items/${id}`, { method: 'DELETE' }),
  stock: (a: { id: string; body: Q }) =>
    api<any>(`/inventory/items/${a.id}/stock`, { body: a.body }),
  movements: (p: Q) => api<{ rows: any[]; meta: any }>(`/inventory/movements${qs({ ...p })}`),
  reverse: (a: { id: string; body: Q }) =>
    api(`/inventory/movements/${a.id}/reverse`, { body: a.body }),
};
