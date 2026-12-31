import { api, qs } from '../lib/api';

export const messAttendanceService = {
  roster: (p: { hostelId: string; date: string; meal: string }) =>
    api<any>(`/mess/attendance/roster${qs({ ...p })}`),
  mark: (body: Record<string, unknown>) => api<any>('/mess/attendance/mark', { body }),
  summary: (p: { hostelId: string; from: string; to: string }) =>
    api<any>(`/mess/attendance/summary${qs({ ...p })}`),
};
