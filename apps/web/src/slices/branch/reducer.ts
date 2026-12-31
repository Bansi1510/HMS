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
import { fetchBranches } from './thunk';

const initialState = { list: loadable(emptyList()) as Loadable<ListData> };
const slice = createSlice({
  name: 'branch',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchBranches.pending, (s) => onPending(s.list))
      .addCase(fetchBranches.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchBranches.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectBranches = (s: Record<string, any>) => s.branch.list as Loadable<ListData>;
export default slice.reducer;
