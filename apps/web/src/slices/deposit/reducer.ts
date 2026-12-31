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
import { fetchDeposit, fetchDeposits } from './thunk';

interface State {
  list: Loadable<ListData>;
  latest: string;
  detail: Loadable<any>;
}
const initialState: State = { list: loadable(emptyList()), latest: '', detail: loadable(null) };
const slice = createSlice({
  name: 'deposit',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchDeposits.pending, (s, a) => {
        s.latest = a.meta.requestId;
        onPending(s.list);
      })
      .addCase(fetchDeposits.fulfilled, (s, a) => {
        if (s.latest === a.meta.requestId) onFulfilled(s.list, a.payload);
      })
      .addCase(fetchDeposits.rejected, (s, a) => {
        if (s.latest === a.meta.requestId) onRejected(s.list, a.payload);
      })
      .addCase(fetchDeposit.pending, (s, a) => {
        if (s.detail.data?.id !== a.meta.arg) s.detail.data = null;
        onPending(s.detail);
      })
      .addCase(fetchDeposit.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchDeposit.rejected, (s, a) => onRejected(s.detail, a.payload)),
});
type Root = Record<string, any>;
export const selectDeposits = (s: Root) => s.deposit.list as Loadable<ListData>;
export const selectDeposit = (s: Root) => s.deposit.detail as Loadable<any>;
export default slice.reducer;
