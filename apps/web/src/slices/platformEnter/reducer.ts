import { createSlice } from '@reduxjs/toolkit';
import { enterPlatformOrganization } from './thunk';

/** Tracks the last mock login so the UI can tell which organization was opened. */
const initialState: { entering: boolean; last: string | null } = { entering: false, last: null };
const slice = createSlice({
  name: 'platformEnter',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(enterPlatformOrganization.pending, (s) => {
        s.entering = true;
      })
      .addCase(enterPlatformOrganization.fulfilled, (s, a) => {
        s.entering = false;
        s.last = a.payload.organization;
      })
      .addCase(enterPlatformOrganization.rejected, (s) => {
        s.entering = false;
      }),
});
export default slice.reducer;
