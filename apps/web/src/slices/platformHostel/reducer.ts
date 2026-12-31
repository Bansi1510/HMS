import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchPlatformHome, fetchPlatformHostels, fetchPlatformTopHostels } from './thunk';

type L = Loadable<any | null>;
const initialState: { home: L; all: L; top: L } = {
  home: loadable<any | null>(null),
  all: loadable<any | null>(null),
  top: loadable<any | null>(null),
};
const slice = createSlice({
  name: 'platformHostel',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchPlatformHome.pending, (s) => onPending(s.home))
      .addCase(fetchPlatformHome.fulfilled, (s, a) => onFulfilled(s.home, a.payload))
      .addCase(fetchPlatformHome.rejected, (s, a) => onRejected(s.home, a.payload))
      .addCase(fetchPlatformHostels.pending, (s) => onPending(s.all))
      .addCase(fetchPlatformHostels.fulfilled, (s, a) => onFulfilled(s.all, a.payload))
      .addCase(fetchPlatformHostels.rejected, (s, a) => onRejected(s.all, a.payload))
      .addCase(fetchPlatformTopHostels.pending, (s) => onPending(s.top))
      .addCase(fetchPlatformTopHostels.fulfilled, (s, a) => onFulfilled(s.top, a.payload))
      .addCase(fetchPlatformTopHostels.rejected, (s, a) => onRejected(s.top, a.payload)),
});
type S = Record<string, any>;
export const selectPlatformHome = (s: S) => s.platformHostel.home as L;
export const selectPlatformHostels = (s: S) => s.platformHostel.all as L;
export const selectPlatformTopHostels = (s: S) => s.platformHostel.top as L;
export default slice.reducer;
