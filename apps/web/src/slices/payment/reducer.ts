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
import { fetchPayments } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'payment',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchPayments.pending, (s) => onPending(s.list))
      .addCase(fetchPayments.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchPayments.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectPayments = (s: Record<string, any>) => s.payment.list as Loadable<ListData>;
export default slice.reducer;
