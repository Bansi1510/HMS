import { papi } from '../lib/platformApi';

export const platformDashboardService = {
  get: () => papi<any>('/dashboard'),
};
