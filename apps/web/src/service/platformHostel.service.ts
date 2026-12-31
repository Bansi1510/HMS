import { papi } from '../lib/platformApi';
import { qs } from '../lib/api';

export const platformHostelService = {
  list: (p: Record<string, unknown>) => papi<any>(`/hostels${qs(p as any)}`),
  create: (body: Record<string, unknown>) => papi('/hostels', { method: 'POST', body }),
  update: (id: string, body: Record<string, unknown>) =>
    papi(`/hostels/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => papi(`/hostels/${id}`, { method: 'DELETE' }),
};
