import { apiThunk } from '../../store/helpers';
import { platformBillingService as svc } from '../../service/platformBilling.service';

export const fetchPlatformManualPayments = apiThunk('platformBilling/fetchManual', (s: string) =>
  svc.manual(s),
);
export const decidePlatformManualPayment = apiThunk(
  'platformBilling/decide',
  (a: { id: string; decision: 'approve' | 'reject'; note?: string }) =>
    svc.decide(a.id, a.decision, a.note),
);
export const fetchPlatformProofUrl = apiThunk('platformBilling/proof', (id: string) =>
  svc.proofUrl(id),
);
export const fetchPlatformSubscriptions = apiThunk('platformBilling/fetchSubs', (s: string) =>
  svc.subs(s),
);
export const extendPlatformSubscription = apiThunk(
  'platformBilling/extend',
  (a: { orgId: string; days: number; reason: string }) => svc.extend(a.orgId, a.days, a.reason),
);
export const fetchPlatformPlans = apiThunk('platformBilling/fetchPlans', () => svc.plans());
export const updatePlatformPlan = apiThunk(
  'platformBilling/updatePlan',
  (a: { id: string; body: Record<string, unknown> }) => svc.updatePlan(a.id, a.body),
);
export const fetchPlatformPayments = apiThunk('platformBilling/fetchPayments', () =>
  svc.payments(),
);
export const fetchPlatformInvoices = apiThunk('platformBilling/fetchInvoices', () =>
  svc.invoices(),
);
export const fetchPlatformWebhookEvents = apiThunk('platformBilling/fetchEvents', () =>
  svc.events(),
);
export const runPlatformBillingOp = apiThunk('platformBilling/run', (p: string) => svc.run(p));
