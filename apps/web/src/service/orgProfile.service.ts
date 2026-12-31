// Plain API calls for the current organization's profile (no Redux in here).
import { api } from '../lib/api';

export const orgProfileService = {
  get: () => api<any>('/organizations/current'),
  save: (body: Record<string, unknown>) => api('/organizations/current', { method: 'PATCH', body }),
};
