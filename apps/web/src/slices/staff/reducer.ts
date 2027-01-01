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
import { fetchStaff } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'staff',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchStaff.pending, (s) => onPending(s.list))
      .addCase(fetchStaff.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchStaff.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectStaff = (s: Record<string, any>) => s.staff.list as Loadable<ListData>;
export default slice.reducer;
