import { createSlice } from '@reduxjs/toolkit';
import {
  emptyList,
  loadable,
  onFulfilled,
  onPending,
  onRejected,
  type ListData,
  type Loadable,
} from '../../store/helpers';
import {
  fetchPurchaseOrder,
  fetchPurchaseOrderRefs,
  fetchPurchaseOrderSummary,
  fetchPurchaseOrders,
} from './thunk';

interface State {
  list: Loadable<ListData>;
  summary: Loadable<any>;
  detail: Loadable<any>;
  refs: { hostelId: string; vendors: any[]; items: any[] };
}
const initialState: State = {
  list: loadable(emptyList()),
  summary: loadable(null),
  detail: loadable(null),
  refs: { hostelId: '', vendors: [], items: [] },
};
const slice = createSlice({
  name: 'purchaseorder',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchPurchaseOrders.pending, (s) => onPending(s.list))
      .addCase(fetchPurchaseOrders.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchPurchaseOrders.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchPurchaseOrderSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchPurchaseOrder.pending, (s) => onPending(s.detail))
      .addCase(fetchPurchaseOrder.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchPurchaseOrder.rejected, (s, a) => onRejected(s.detail, a.payload))
      .addCase(fetchPurchaseOrderRefs.fulfilled, (s, a) => {
        s.refs = a.payload;
      }),
});
export const selectPurchaseOrders = (s: Record<string, any>) =>
  s.purchaseorder.list as Loadable<ListData>;
export const selectPurchaseOrderSummary = (s: Record<string, any>) =>
  s.purchaseorder.summary as Loadable<any>;
export const selectPurchaseOrder = (s: Record<string, any>) =>
  s.purchaseorder.detail as Loadable<any>;
export const selectPurchaseOrderRefs = (s: Record<string, any>) =>
  s.purchaseorder.refs as State['refs'];
export default slice.reducer;
