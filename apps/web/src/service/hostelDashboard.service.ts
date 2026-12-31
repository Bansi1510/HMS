import { api } from '../lib/api';

export const hostelDashboardService = {
  get: (id: string) => api<any>(`/dashboard/hostels/${id}`),
};
