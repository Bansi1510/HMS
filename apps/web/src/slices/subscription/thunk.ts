import { apiThunk } from '../../store/helpers';
import { subscriptionService } from '../../service/subscription.service';

export const fetchSubscription = apiThunk('subscription/fetchCurrent', () =>
  subscriptionService.current(),
);
export const fetchPlans = apiThunk('subscription/fetchPlans', () => subscriptionService.plans());
export const checkoutPlan = apiThunk(
  'subscription/checkout',
  (a: { planCode: string; billingCycle: string }) =>
    subscriptionService.checkout(a.planCode, a.billingCycle),
);
export const subscriptionAction = apiThunk('subscription/action', (p: string) =>
  subscriptionService.action(p),
);
export const fetchSubInvoices = apiThunk('subscription/fetchInvoices', () =>
  subscriptionService.invoices(),
);
export const fetchSubInvoice = apiThunk('subscription/fetchInvoice', (id: string) =>
  subscriptionService.invoice(id),
);
export const fetchSubPayments = apiThunk('subscription/fetchPayments', () =>
  subscriptionService.payments(),
);
export const fetchSubHistory = apiThunk('subscription/fetchHistory', () =>
  subscriptionService.history(),
);
export const payRazorpay = apiThunk('subscription/payRazorpay', (id: string) =>
  subscriptionService.payRazorpay(id),
);
export const payManual = apiThunk(
  'subscription/payManual',
  (a: { id: string; body: Record<string, unknown>; file: File | null }) =>
    subscriptionService
      .uploadProof(a.file)
      .then((proofFileId) => subscriptionService.payManual(a.id, { ...a.body, proofFileId })),
);
