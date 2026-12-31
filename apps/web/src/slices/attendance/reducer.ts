import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchAttendanceSummary, fetchRoster } from './thunk';

interface State {
  roster: Loadable<any>;
  summary: Loadable<any>;
}
const initialState: State = { roster: loadable(null), summary: loadable(null) };
const slice = createSlice({
  name: 'attendance',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchRoster.pending, (s) => {
        s.roster.data = null;
        onPending(s.roster);
      })
      .addCase(fetchRoster.fulfilled, (s, a) => onFulfilled(s.roster, a.payload))
      .addCase(fetchRoster.rejected, (s, a) => onRejected(s.roster, a.payload))
      .addCase(fetchAttendanceSummary.pending, (s) => {
        s.summary.data = null;
        onPending(s.summary);
      })
      .addCase(fetchAttendanceSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchAttendanceSummary.rejected, (s, a) => onRejected(s.summary, a.payload)),
});
export const selectRoster = (s: Record<string, any>) => s.attendance.roster as Loadable<any>;
export const selectAttendanceSummary = (s: Record<string, any>) =>
  s.attendance.summary as Loadable<any>;
export default slice.reducer;
