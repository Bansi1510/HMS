import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import {
  fetchPlatformMembers,
  fetchPlatformOrgOptions,
  fetchPlatformOrganization,
  fetchPlatformOrganizations,
} from './thunk';

type L = Loadable<any | null>;
const initialState: { list: L; options: L; detail: L; members: L } = {
  list: loadable<any | null>(null),
  options: loadable<any | null>(null),
  detail: loadable<any | null>(null),
  members: loadable<any | null>(null),
};
const slice = createSlice({
  name: 'platformOrganization',
  initialState,
  reducers: {
    /** Clear the detail panel so a previous organization never flashes. */
    resetPlatformOrganizationDetail: (s) => {
      s.detail = loadable<any | null>(null);
    },
  },
  extraReducers: (b) =>
    b
      .addCase(fetchPlatformOrganizations.pending, (s) => onPending(s.list))
      .addCase(fetchPlatformOrganizations.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchPlatformOrganizations.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchPlatformOrgOptions.pending, (s) => onPending(s.options))
      .addCase(fetchPlatformOrgOptions.fulfilled, (s, a) => onFulfilled(s.options, a.payload))
      .addCase(fetchPlatformOrgOptions.rejected, (s, a) => onRejected(s.options, a.payload))
      .addCase(fetchPlatformOrganization.pending, (s) => onPending(s.detail))
      .addCase(fetchPlatformOrganization.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchPlatformOrganization.rejected, (s, a) => onRejected(s.detail, a.payload))
      .addCase(fetchPlatformMembers.pending, (s) => {
        s.members = loadable<any | null>(null);
        onPending(s.members);
      })
      .addCase(fetchPlatformMembers.fulfilled, (s, a) => onFulfilled(s.members, a.payload))
      .addCase(fetchPlatformMembers.rejected, (s, a) => onRejected(s.members, a.payload)),
});
export const { resetPlatformOrganizationDetail } = slice.actions;
type S = Record<string, any>;
export const selectPlatformOrganizations = (s: S) => s.platformOrganization.list as L;
export const selectPlatformOrgOptions = (s: S) => s.platformOrganization.options as L;
export const selectPlatformOrganization = (s: S) => s.platformOrganization.detail as L;
export const selectPlatformMembers = (s: S) => s.platformOrganization.members as L;
export default slice.reducer;
