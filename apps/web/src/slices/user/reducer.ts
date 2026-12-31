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
import { fetchMemberRoles, fetchMembers } from './thunk';

const initialState = {
  list: loadable(emptyList()) as Loadable<ListData>,
  memberRoles: loadable<any[]>([]),
};
const slice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    clearMemberRoles: (s) => {
      s.memberRoles = loadable<any[]>([]);
    },
  },
  extraReducers: (b) =>
    b
      .addCase(fetchMembers.pending, (s) => onPending(s.list))
      .addCase(fetchMembers.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchMembers.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchMemberRoles.pending, (s) => onPending(s.memberRoles))
      .addCase(fetchMemberRoles.fulfilled, (s, a) => onFulfilled(s.memberRoles, a.payload))
      .addCase(fetchMemberRoles.rejected, (s, a) => onRejected(s.memberRoles, a.payload)),
});
export const { clearMemberRoles } = slice.actions;
export const selectMembers = (s: Record<string, any>) => s.user.list as Loadable<ListData>;
export const selectMemberRoles = (s: Record<string, any>) => s.user.memberRoles as Loadable<any[]>;
export default slice.reducer;
