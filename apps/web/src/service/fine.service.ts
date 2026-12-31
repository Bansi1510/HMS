import { api, qs } from '../lib/api';

export interface FineQuery {
  page?: number;
  limit?: number;
  status?: string;
  q?: string;
}
export const fineService = {
  list: (p: FineQuery) => api<{ rows: any[]; meta: any }>(`/fees/fines${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/fees/fines', { body }),
};
