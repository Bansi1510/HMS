import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchStaffRoster, fetchStaffSummary } from './thunk';

interface State {
  roster: Loadable<any>;
  summary: Loadable<any>;
}
const initialState: State = { roster: loadable(null), summary: loadable(null) };
const slice = createSlice({
  name: 'staffAttendance',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchStaffRoster.pending, (s) => {
        s.roster.data = null;
        onPending(s.roster);
      })
      .addCase(fetchStaffRoster.fulfilled, (s, a) => onFulfilled(s.roster, a.payload))
      .addCase(fetchStaffRoster.rejected, (s, a) => onRejected(s.roster, a.payload))
      .addCase(fetchStaffSummary.pending, (s) => {
        s.summary.data = null;
        onPending(s.summary);
      })
      .addCase(fetchStaffSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchStaffSummary.rejected, (s, a) => onRejected(s.summary, a.payload)),
});
export const selectStaffRoster = (s: Record<string, any>) =>
  s.staffAttendance.roster as Loadable<any>;
export const selectStaffSummary = (s: Record<string, any>) =>
  s.staffAttendance.summary as Loadable<any>;
export default slice.reducer;
