import { api, qs } from '../lib/api';

export const auditLogService = {
  list: (p: Record<string, unknown>) =>
    api<{ rows: any[]; meta: any }>(`/audit-logs${qs({ ...p })}`),
  facets: () => api<{ entities: string[]; actions: string[] }>('/audit-logs/facets'),
};
