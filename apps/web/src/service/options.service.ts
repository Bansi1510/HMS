import { api, qs } from '../lib/api';

/** Dropdown source: first 100 rows of a list endpoint (hostels, roles, plans ...). */
export const optionsService = {
  list: (path: string) => api<{ rows: any[] }>(`${path}${qs({ limit: 100 })}`),
};
