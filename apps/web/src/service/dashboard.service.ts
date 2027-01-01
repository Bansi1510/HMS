import { api } from '../lib/api';

export type DashboardRange = 'month' | '30d' | 'year';

export const dashboardService = {
  organization: (range: DashboardRange = 'month') => api<any>(`/dashboard?range=${range}`),
};
