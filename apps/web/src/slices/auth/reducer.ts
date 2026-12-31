import { createSlice } from '@reduxjs/toolkit';
import type { AuthSnapshot } from '../../service/auth.service';
import { bootstrapAuth, fetchMe } from './thunk';

const initialState: AuthSnapshot = {
  status: 'loading',
  organizations: [],
  activeOrganizationId: null,
  me: null,
};
const slice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    /** After the store was reset on sign-out / session expiry. */
    markAnonymous: () => ({ ...initialState, status: 'anonymous' as const }),
  },
  extraReducers: (b) =>
    b
      .addCase(bootstrapAuth.fulfilled, (_s, a) => a.payload)
      .addCase(bootstrapAuth.rejected, () => ({ ...initialState, status: 'anonymous' as const }))
      .addCase(fetchMe.fulfilled, (s, a) => {
        s.me = a.payload;
      }),
});
export const { markAnonymous } = slice.actions;
export const selectAuth = (s: Record<string, any>) => s.auth as AuthSnapshot;
export default slice.reducer;
