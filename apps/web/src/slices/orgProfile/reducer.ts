import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchOrgProfile } from './thunk';

const slice = createSlice({
  name: 'orgProfile',
  initialState: { profile: loadable<any>(null) },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchOrgProfile.pending, (s) => onPending(s.profile))
      .addCase(fetchOrgProfile.fulfilled, (s, a) => onFulfilled(s.profile, a.payload))
      .addCase(fetchOrgProfile.rejected, (s, a) => onRejected(s.profile, a.payload)),
});
export const selectOrgProfile = (s: Record<string, any>) => s.orgProfile.profile as Loadable<any>;
export default slice.reducer;
