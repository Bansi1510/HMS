import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchLedger } from './thunk';

interface State {
  report: Loadable<any>;
}
const initialState: State = { report: loadable(null) };
const slice = createSlice({
  name: 'ledger',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchLedger.pending, (s) => onPending(s.report))
      .addCase(fetchLedger.fulfilled, (s, a) => onFulfilled(s.report, a.payload))
      .addCase(fetchLedger.rejected, (s, a) => onRejected(s.report, a.payload)),
});
export const selectLedger = (s: Record<string, any>) => s.ledger.report as Loadable<any>;
export default slice.reducer;
