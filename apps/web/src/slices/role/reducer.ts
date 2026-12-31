import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchRole, fetchRoles } from './thunk';

const initialState = { list: loadable<any[]>([]), detail: loadable<any>(null) };
const slice = createSlice({
  name: 'role',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchRoles.pending, (s) => onPending(s.list))
      .addCase(fetchRoles.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchRoles.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchRole.pending, (s, a) => {
        // another role than the one on screen: drop it so its rights are never shown for the wrong role
        if (s.detail.data?.id !== a.meta.arg) s.detail.data = null;
        onPending(s.detail);
      })
      .addCase(fetchRole.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchRole.rejected, (s, a) => onRejected(s.detail, a.payload)),
});
export const selectRoles = (s: Record<string, any>) => s.role.list as Loadable<any[]>;
export const selectRole = (s: Record<string, any>) => s.role.detail as Loadable<any>;
export default slice.reducer;
