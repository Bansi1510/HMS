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
import { fetchLeaves } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'leave',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchLeaves.pending, (s) => onPending(s.list))
      .addCase(fetchLeaves.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchLeaves.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectLeaves = (s: Record<string, any>) => s.leave.list as Loadable<ListData>;
export default slice.reducer;
