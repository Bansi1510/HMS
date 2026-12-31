import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchPlatformAudit } from './thunk';

const initialState: { list: Loadable<any[] | null> } = { list: loadable<any[] | null>(null) };
const slice = createSlice({
  name: 'platformAudit',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchPlatformAudit.pending, (s) => onPending(s.list))
      .addCase(fetchPlatformAudit.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchPlatformAudit.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectPlatformAudit = (s: Record<string, any>) =>
  s.platformAudit.list as Loadable<any[] | null>;
export default slice.reducer;
