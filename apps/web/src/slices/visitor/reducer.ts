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
import { fetchVisitors } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'visitor',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchVisitors.pending, (s) => onPending(s.list))
      .addCase(fetchVisitors.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchVisitors.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectVisitors = (s: Record<string, any>) => s.visitor.list as Loadable<ListData>;
export default slice.reducer;
