// Plain API calls for the leave feature (no Redux in here). The thunks in slices/leave/thunk.ts call these.
import { api, qs } from '../lib/api';

export interface LeaveQuery {
  page?: number;
  limit?: number;
  status?: string;
  q?: string;
}
export const leaveService = {
  list: (p: LeaveQuery) => api<{ rows: any[]; meta: any }>(`/leaves${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/leaves', { body }),
  approve: (id: string) => api(`/leaves/${id}/approve`, { body: {} }),
};
