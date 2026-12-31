import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import {
  fetchPlans,
  fetchSubHistory,
  fetchSubInvoice,
  fetchSubInvoices,
  fetchSubPayments,
  fetchSubscription,
} from './thunk';

interface State {
  current: Loadable<any>;
  plans: Loadable<any[]>;
  invoices: Loadable<any[]>;
  invoice: Loadable<any>;
  payments: Loadable<any[]>;
  history: Loadable<any[]>;
}
const initialState: State = {
  current: loadable(null),
  plans: loadable([]),
  invoices: loadable([]),
  invoice: loadable(null),
  payments: loadable([]),
  history: loadable([]),
};
const slice = createSlice({
  name: 'subscription',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchSubscription.pending, (s) => onPending(s.current))
      .addCase(fetchSubscription.fulfilled, (s, a) => onFulfilled(s.current, a.payload))
      .addCase(fetchSubscription.rejected, (s, a) => onRejected(s.current, a.payload))
      .addCase(fetchPlans.pending, (s) => onPending(s.plans))
      .addCase(fetchPlans.fulfilled, (s, a) => onFulfilled(s.plans, a.payload))
      .addCase(fetchPlans.rejected, (s, a) => onRejected(s.plans, a.payload))
      .addCase(fetchSubInvoices.pending, (s) => onPending(s.invoices))
      .addCase(fetchSubInvoices.fulfilled, (s, a) => onFulfilled(s.invoices, a.payload))
      .addCase(fetchSubInvoices.rejected, (s, a) => onRejected(s.invoices, a.payload))
      .addCase(fetchSubInvoice.pending, (s) => onPending(s.invoice))
      .addCase(fetchSubInvoice.fulfilled, (s, a) => onFulfilled(s.invoice, a.payload))
      .addCase(fetchSubInvoice.rejected, (s, a) => onRejected(s.invoice, a.payload))
      .addCase(fetchSubPayments.pending, (s) => onPending(s.payments))
      .addCase(fetchSubPayments.fulfilled, (s, a) => onFulfilled(s.payments, a.payload))
      .addCase(fetchSubPayments.rejected, (s, a) => onRejected(s.payments, a.payload))
      .addCase(fetchSubHistory.pending, (s) => onPending(s.history))
      .addCase(fetchSubHistory.fulfilled, (s, a) => onFulfilled(s.history, a.payload))
      .addCase(fetchSubHistory.rejected, (s, a) => onRejected(s.history, a.payload)),
});
type S = Record<string, any>;
export const selectCurrent = (s: S) => s.subscription.current as Loadable<any>;
export const selectPlans = (s: S) => s.subscription.plans as Loadable<any[]>;
export const selectSubInvoices = (s: S) => s.subscription.invoices as Loadable<any[]>;
export const selectSubInvoice = (s: S) => s.subscription.invoice as Loadable<any>;
export const selectSubPayments = (s: S) => s.subscription.payments as Loadable<any[]>;
export const selectSubHistory = (s: S) => s.subscription.history as Loadable<any[]>;
export default slice.reducer;
