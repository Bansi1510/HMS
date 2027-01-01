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
import { fetchVendors } from './thunk';

const slice = createSlice({
  name: 'vendor',
  initialState: { list: loadable(emptyList()) as Loadable<ListData> },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchVendors.pending, (s) => onPending(s.list))
      .addCase(fetchVendors.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchVendors.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectVendors = (s: Record<string, any>) => s.vendor.list as Loadable<ListData>;
export default slice.reducer;
