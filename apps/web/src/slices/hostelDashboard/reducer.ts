import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchHostelDashboard } from './thunk';

interface State {
  data: Loadable<any>;
  /** Hostel the data belongs to, so another hostel never shows stale numbers. */
  forId: string | null;
}
const initialState: State = { data: loadable(null), forId: null };
const slice = createSlice({
  name: 'hostelDashboard',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchHostelDashboard.pending, (s, a) => {
        if (s.forId !== a.meta.arg) s.data.data = null;
        s.forId = a.meta.arg;
        onPending(s.data);
      })
      .addCase(fetchHostelDashboard.fulfilled, (s, a) => {
        if (s.forId === a.meta.arg) onFulfilled(s.data, a.payload);
      })
      .addCase(fetchHostelDashboard.rejected, (s, a) => {
        if (s.forId === a.meta.arg) onRejected(s.data, a.payload);
      }),
});
export const selectHostelDashboard = (s: Record<string, any>) =>
  s.hostelDashboard.data as Loadable<any>;
export default slice.reducer;
