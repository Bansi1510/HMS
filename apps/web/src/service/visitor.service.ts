import { api, qs } from '../lib/api';

export const visitorService = {
  list: (p: Record<string, unknown>) => api<{ rows: any[]; meta: any }>(`/visitors${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/visitors', { body }),
  remove: (id: string) => api(`/visitors/${id}`, { method: 'DELETE' }),
  /** approve | check-in | check-out */
  step: (a: { id: string; action: string }) => api(`/visitors/${a.id}/${a.action}`, { body: {} }),
};
