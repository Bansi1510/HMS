import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const purchaseOrderService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/purchase-orders${qs({ ...p })}`),
  summary: (p: Q) => api<any>(`/purchase-orders/summary${qs({ ...p })}`),
  get: (id: string) => api<any>(`/purchase-orders/${id}`),
  create: (body: Q) => api<any>('/purchase-orders', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/purchase-orders/${a.id}`, { method: 'PATCH', body: a.body }),
  approve: (id: string) => api(`/purchase-orders/${id}/approve`, { body: {} }),
  receive: (a: { id: string; body: Q }) =>
    api(`/purchase-orders/${a.id}/receive`, { body: a.body }),
  remove: (id: string) => api(`/purchase-orders/${id}`, { method: 'DELETE' }),
  vendors: () => api<{ rows: any[] }>(`/vendors${qs({ active: 1, limit: 100 })}`),
  items: (hostelId: string) =>
    api<{ rows: any[] }>(`/inventory/items${qs({ hostelId, active: 1, limit: 100 })}`),
};
