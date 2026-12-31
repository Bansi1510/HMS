import { api } from '../lib/api';

export const dashboardService = {
  organization: () => api<any>('/dashboard'),
};
