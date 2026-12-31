// Bed allocation calls (pages/allocation/Allocations.tsx).
import { api, qs } from '../lib/api';

export const allocationService = {
  list: (p: Record<string, unknown>) => api<{ rows: any[]; meta: any }>(`/allocations${qs(p)}`),
  freeBeds: (hostelId: string) =>
    api<{ rows: any[] }>(`/beds${qs({ status: 'available', hostelId, limit: 100 })}`),
  allocate: (body: Record<string, unknown>) => api('/allocations', { body }),
  updateRent: (id: string, rent: number) =>
    api(`/allocations/${id}`, { method: 'PATCH', body: { rent } }),
  transfer: (id: string, bedId: string, reason: string) =>
    api(`/allocations/${id}/transfer`, { body: { bedId, reason } }),
  act: (id: string, kind: string, body: Record<string, unknown>) =>
    api<any>(`/allocations/${id}/${kind}`, { body }),
  checkIn: (id: string) => api(`/allocations/${id}/check-in`, { body: {} }),
};
