import { api, qs } from '../lib/api';

export const attendanceService = {
  roster: (p: { hostelId: string; date: string }) => api<any>(`/attendance/roster${qs({ ...p })}`),
  mark: (body: Record<string, unknown>) => api<any>('/attendance/mark', { body }),
  summary: (p: { hostelId: string; from: string; to: string }) =>
    api<any>(`/attendance/summary${qs({ ...p })}`),
};
