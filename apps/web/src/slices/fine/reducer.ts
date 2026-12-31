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
import { fetchFines } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'fine',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchFines.pending, (s) => onPending(s.list))
      .addCase(fetchFines.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchFines.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectFines = (s: Record<string, any>) => s.fine.list as Loadable<ListData>;
export default slice.reducer;
