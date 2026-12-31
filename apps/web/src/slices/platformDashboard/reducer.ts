import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchPlatformDashboard } from './thunk';

const initialState: { dash: Loadable<any | null> } = { dash: loadable<any | null>(null) };
const slice = createSlice({
  name: 'platformDashboard',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchPlatformDashboard.pending, (s) => onPending(s.dash))
      .addCase(fetchPlatformDashboard.fulfilled, (s, a) => onFulfilled(s.dash, a.payload))
      .addCase(fetchPlatformDashboard.rejected, (s, a) => onRejected(s.dash, a.payload)),
});
export const selectPlatformDashboard = (s: Record<string, any>) =>
  s.platformDashboard.dash as Loadable<any | null>;
export default slice.reducer;
