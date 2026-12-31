import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchRbacAudit } from './thunk';

const slice = createSlice({
  name: 'rbacAudit',
  initialState: { list: loadable<any[]>([]) },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchRbacAudit.pending, (s) => onPending(s.list))
      .addCase(fetchRbacAudit.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchRbacAudit.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectRbacAudit = (s: Record<string, any>) => s.rbacAudit.list as Loadable<any[]>;
export default slice.reducer;
