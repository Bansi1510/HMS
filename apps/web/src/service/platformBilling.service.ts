import { papi } from '../lib/platformApi';

export const platformBillingService = {
  manual: (status: string) => papi<any[]>(`/manual-payments?status=${status}`),
  decide: (id: string, d: 'approve' | 'reject', note?: string) =>
    papi(`/manual-payments/${id}/${d}`, { body: { note } }),
  proofUrl: (id: string) => papi<any>(`/manual-payments/${id}/proof`),
  subs: (status: string) => papi<any[]>(`/subscriptions${status ? `?status=${status}` : ''}`),
  extend: (orgId: string, days: number, reason: string) =>
    papi(`/organizations/${orgId}/subscription/extend`, { body: { days, reason } }),
  plans: () => papi<any[]>('/plans'),
  updatePlan: (id: string, body: Record<string, unknown>) =>
    papi(`/plans/${id}`, { method: 'PATCH', body }),
  payments: () => papi<any[]>('/payments'),
  invoices: () => papi<any[]>('/invoices'),
  events: () => papi<any[]>('/webhook-events'),
  run: (p: string) => papi<any>(`/billing/${p}`, { body: {} }),
};
