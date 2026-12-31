// Plain API calls for the per-organization menu order (no Redux in here).
import { api } from '../lib/api';

export const menuOrderService = {
  get: () => api<any[]>('/rbac/menu-order'),
  save: (items: any[]) => api('/rbac/menu-order', { method: 'PUT', body: { items } }),
};
