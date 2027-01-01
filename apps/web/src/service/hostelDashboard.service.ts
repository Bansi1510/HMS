import { api } from '../lib/api';
import type { DashboardRange } from './dashboard.service';

export const hostelDashboardService = {
  get: (id: string, range: DashboardRange = 'month') =>
    api<any>(`/dashboard/hostels/${id}?range=${range}`),
};
