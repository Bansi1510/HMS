import { api, qs } from '../lib/api';

type Q = Record<string, unknown>;
export const complaintService = {
  list: (p: Q) => api<{ rows: any[]; meta: any }>(`/complaints${qs({ ...p })}`),
  summary: (p: Q) => api<any>(`/complaints/summary${qs({ ...p })}`),
  get: (id: string) => api<any>(`/complaints/${id}`),
  create: (body: Q) => api<any>('/complaints', { body }),
  update: (a: { id: string; body: Q }) =>
    api(`/complaints/${a.id}`, { method: 'PATCH', body: a.body }),
  assign: (a: { id: string; staffId: string | null }) =>
    api(`/complaints/${a.id}/assign`, { body: { staffId: a.staffId } }),
  setStatus: (a: { id: string; status: string; note?: string }) =>
    api(`/complaints/${a.id}/status`, { body: { status: a.status, note: a.note || undefined } }),
  comment: (a: { id: string; body: string; isInternal: boolean }) =>
    api(`/complaints/${a.id}/comments`, { body: { body: a.body, isInternal: a.isInternal } }),
  remove: (id: string) => api(`/complaints/${id}`, { method: 'DELETE' }),
  // dropdown sources for the form (active staff and rooms of one hostel)
  staff: (hostelId: string) =>
    api<{ rows: any[] }>(`/staff${qs({ hostelId, status: 'active', limit: 100 })}`),
  rooms: (hostelId: string) => api<{ rows: any[] }>(`/rooms${qs({ hostelId, limit: 100 })}`),
};
