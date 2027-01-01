import { api, qs } from '../lib/api';

export const staffAttendanceService = {
  roster: (p: { hostelId: string; date: string }) =>
    api<any>(`/staff/attendance/roster${qs({ ...p })}`),
  mark: (body: Record<string, unknown>) => api<any>('/staff/attendance/mark', { body }),
  summary: (p: { hostelId: string; month: string }) =>
    api<any>(`/staff/attendance/summary${qs({ ...p })}`),
};
