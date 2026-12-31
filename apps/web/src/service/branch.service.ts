// Plain API calls for branches (no Redux in here).
import { api, qs } from '../lib/api';

export interface BranchQuery {
  page?: number;
  limit?: number;
  q?: string;
}
export const branchService = {
  list: (p: BranchQuery) =>
    api<{ rows: any[]; meta: any }>(`/organizations/branches${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/organizations/branches', { body }),
  update: (id: string, body: Record<string, unknown>) =>
    api(`/organizations/branches/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => api(`/organizations/branches/${id}`, { method: 'DELETE' }),
};
