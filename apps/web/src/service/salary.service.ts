import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const salaryService = {
  list: (p: Q) => api<any>(`/staff/salary${qs({ ...p })}`),
  generate: (body: Q) => api<any>('/staff/salary/generate', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/staff/salary/${a.id}`, { method: 'PATCH', body: a.body }),
  approve: (id: string) => api(`/staff/salary/${id}/approve`, { body: {} }),
  pay: (a: { id: string; body: Q }) => api(`/staff/salary/${a.id}/pay`, { body: a.body }),
};
