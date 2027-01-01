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
import { fetchShiftOptions, fetchShifts } from './thunk';

interface State {
  list: Loadable<ListData>;
  options: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()), options: loadable(emptyList()) };
const slice = createSlice({
  name: 'shift',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchShifts.pending, (s) => onPending(s.list))
      .addCase(fetchShifts.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchShifts.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchShiftOptions.pending, (s) => onPending(s.options))
      .addCase(fetchShiftOptions.fulfilled, (s, a) => onFulfilled(s.options, a.payload))
      .addCase(fetchShiftOptions.rejected, (s, a) => onRejected(s.options, a.payload)),
});
export const selectShifts = (s: Record<string, any>) => s.shift.list as Loadable<ListData>;
export const selectShiftOptions = (s: Record<string, any>) => s.shift.options as Loadable<ListData>;
export default slice.reducer;
