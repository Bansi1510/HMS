// Generic CRUD calls used by pages/infrastructure/Resource.tsx (one REST collection per path).
import { api, qs } from '../lib/api';

export const resourceService = {
  list: (path: string, params: Record<string, unknown>) =>
    api<{ rows: any[]; meta: any }>(`${path}${qs(params)}`),
  create: (path: string, body: Record<string, unknown>) => api(path, { body }),
  update: (path: string, id: string, body: Record<string, unknown>) =>
    api(`${path}/${id}`, { method: 'PATCH', body }),
  remove: (path: string, id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
};
