import { papi } from '../lib/platformApi';

export const platformAuditService = {
  list: () => papi<any[]>('/audit-logs?limit=100'),
};
