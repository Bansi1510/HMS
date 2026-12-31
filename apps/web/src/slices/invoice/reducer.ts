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
import { fetchInvoice, fetchInvoices } from './thunk';

interface State {
  list: Loadable<ListData>;
  detail: Loadable<any>;
}
const initialState: State = { list: loadable(emptyList()), detail: loadable(null) };
const slice = createSlice({
  name: 'invoice',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchInvoices.pending, (s) => onPending(s.list))
      .addCase(fetchInvoices.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchInvoices.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchInvoice.pending, (s) => onPending(s.detail))
      .addCase(fetchInvoice.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchInvoice.rejected, (s, a) => onRejected(s.detail, a.payload)),
});
export const selectInvoices = (s: Record<string, any>) => s.invoice.list as Loadable<ListData>;
export const selectInvoice = (s: Record<string, any>) => s.invoice.detail as Loadable<any>;
export default slice.reducer;
