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
import { fetchMessPlanOptions, fetchMessPlans } from './thunk';

interface State {
  list: Loadable<ListData>;
  options: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()), options: loadable(emptyList()) };
const slice = createSlice({
  name: 'messPlan',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMessPlans.pending, (s) => onPending(s.list))
      .addCase(fetchMessPlans.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchMessPlans.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchMessPlanOptions.pending, (s) => onPending(s.options))
      .addCase(fetchMessPlanOptions.fulfilled, (s, a) => onFulfilled(s.options, a.payload))
      .addCase(fetchMessPlanOptions.rejected, (s, a) => onRejected(s.options, a.payload)),
});
export const selectMessPlans = (s: Record<string, any>) => s.messPlan.list as Loadable<ListData>;
export const selectMessPlanOptions = (s: Record<string, any>) =>
  s.messPlan.options as Loadable<ListData>;
export default slice.reducer;
