import { papi } from '../lib/platformApi';
import { qs } from '../lib/api';

export const platformOrganizationService = {
  list: (p: Record<string, unknown>) => papi<any>(`/organizations${qs(p as any)}`),
  get: (id: string) => papi<any>(`/organizations/${id}`),
  create: (body: Record<string, unknown>) => papi<any>('/organizations', { body }),
  update: (id: string, body: Record<string, unknown>) =>
    papi<any>(`/organizations/${id}`, { method: 'PATCH', body }),
  members: (id: string) => papi<any[]>(`/organizations/${id}/members`),
  change: (id: string, to: 'suspend' | 'activate', reason: string) =>
    papi(`/organizations/${id}/${to}`, { body: { reason } }),
};
