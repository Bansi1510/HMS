import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchMessRoster, fetchMessSummary } from './thunk';

interface State {
  roster: Loadable<any>;
  summary: Loadable<any>;
}
const initialState: State = { roster: loadable(null), summary: loadable(null) };
const slice = createSlice({
  name: 'messAttendance',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMessRoster.pending, (s) => {
        s.roster.data = null;
        onPending(s.roster);
      })
      .addCase(fetchMessRoster.fulfilled, (s, a) => onFulfilled(s.roster, a.payload))
      .addCase(fetchMessRoster.rejected, (s, a) => onRejected(s.roster, a.payload))
      .addCase(fetchMessSummary.pending, (s) => {
        s.summary.data = null;
        onPending(s.summary);
      })
      .addCase(fetchMessSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchMessSummary.rejected, (s, a) => onRejected(s.summary, a.payload)),
});
export const selectMessRoster = (s: Record<string, any>) =>
  s.messAttendance.roster as Loadable<any>;
export const selectMessSummary = (s: Record<string, any>) =>
  s.messAttendance.summary as Loadable<any>;
export default slice.reducer;
