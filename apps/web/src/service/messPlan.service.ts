import { api, qs } from '../lib/api';

export const messPlanService = {
  list: (p: Record<string, unknown>) =>
    api<{ rows: any[]; meta: any }>(`/mess/plans${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/mess/plans', { body }),
  update: (a: { id: string; body: Record<string, unknown> }) =>
    api(`/mess/plans/${a.id}`, { method: 'PATCH', body: a.body }),
  remove: (id: string) => api(`/mess/plans/${id}`, { method: 'DELETE' }),
};
