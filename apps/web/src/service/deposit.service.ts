// Security deposit calls (pages/allocation/Deposits.tsx).
import { api, qs } from '../lib/api';

export const depositService = {
  list: (p: Record<string, unknown>) => api<{ rows: any[]; meta: any }>(`/deposits${qs(p)}`),
  get: (id: string) => api<any>(`/deposits/${id}`),
  collect: (body: Record<string, unknown>) => api<any>('/deposits', { body }),
  refund: (id: string, body: Record<string, unknown>) =>
    api<any>(`/deposits/${id}/refund`, { body }),
  forfeit: (id: string, body: Record<string, unknown>) =>
    api<any>(`/deposits/${id}/forfeit`, { body }),
};
