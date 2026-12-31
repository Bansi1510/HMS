import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, type Loadable } from '../../store/helpers';
import { fetchPlatformMe } from './thunk';

const initialState: { me: Loadable<any | null> } = { me: loadable<any | null>(null) };
const slice = createSlice({
  name: 'platformAuth',
  initialState,
  reducers: {
    /** No session / session expired / signed out: settled with no admin. */
    clearPlatformAdmin: (s) => {
      s.me = { data: null, status: 'ready', error: null };
    },
  },
  extraReducers: (b) =>
    b
      .addCase(fetchPlatformMe.pending, (s) => onPending(s.me))
      .addCase(fetchPlatformMe.fulfilled, (s, a) => onFulfilled(s.me, a.payload))
      .addCase(fetchPlatformMe.rejected, (s) => {
        s.me = { data: null, status: 'ready', error: null };
      }),
});
export const { clearPlatformAdmin } = slice.actions;
export const selectPlatformMe = (s: Record<string, any>) =>
  s.platformAuth.me as Loadable<any | null>;
export default slice.reducer;
