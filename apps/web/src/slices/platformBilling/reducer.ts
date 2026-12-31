import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import {
  fetchPlatformInvoices,
  fetchPlatformManualPayments,
  fetchPlatformPayments,
  fetchPlatformPlans,
  fetchPlatformSubscriptions,
  fetchPlatformWebhookEvents,
} from './thunk';

type L = Loadable<any[] | null>;
const l = (): L => loadable<any[] | null>(null);
const initialState = {
  manual: l(),
  subs: l(),
  plans: l(),
  payments: l(),
  invoices: l(),
  events: l(),
};
type St = typeof initialState;
const slice = createSlice({
  name: 'platformBilling',
  initialState,
  reducers: {},
  extraReducers: (b) => {
    const wire = (t: any, k: keyof St) =>
      b
        .addCase(t.pending, (s: St) => onPending(s[k]))
        .addCase(t.fulfilled, (s: St, a: any) => onFulfilled(s[k], a.payload))
        .addCase(t.rejected, (s: St, a: any) => onRejected(s[k], a.payload));
    wire(fetchPlatformManualPayments, 'manual');
    wire(fetchPlatformSubscriptions, 'subs');
    wire(fetchPlatformPlans, 'plans');
    wire(fetchPlatformPayments, 'payments');
    wire(fetchPlatformInvoices, 'invoices');
    wire(fetchPlatformWebhookEvents, 'events');
  },
});
type S = Record<string, any>;
export const selectPlatformBilling = (s: S) => s.platformBilling as St;
export default slice.reducer;
