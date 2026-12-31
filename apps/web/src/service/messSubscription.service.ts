import { api, qs } from '../lib/api';

export const messSubscriptionService = {
  list: (p: Record<string, unknown>) =>
    api<{ rows: any[]; meta: any }>(`/mess/subscriptions${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/mess/subscriptions', { body }),
  setStatus: (a: { id: string; status: string }) =>
    api(`/mess/subscriptions/${a.id}`, { method: 'PATCH', body: { status: a.status } }),
};
