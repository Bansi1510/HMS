import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchLoginHistory, fetchSessions } from './thunk';

interface State {
  sessions: Loadable<any[]>;
  history: Loadable<any[]>;
}
const initialState: State = { sessions: loadable<any[]>([]), history: loadable<any[]>([]) };
const slice = createSlice({
  name: 'account',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchSessions.pending, (s) => onPending(s.sessions))
      .addCase(fetchSessions.fulfilled, (s, a) => onFulfilled(s.sessions, a.payload))
      .addCase(fetchSessions.rejected, (s, a) => onRejected(s.sessions, a.payload))
      .addCase(fetchLoginHistory.pending, (s) => onPending(s.history))
      .addCase(fetchLoginHistory.fulfilled, (s, a) => onFulfilled(s.history, a.payload))
      .addCase(fetchLoginHistory.rejected, (s, a) => onRejected(s.history, a.payload)),
});
export const selectSessions = (s: Record<string, any>) => s.account.sessions as Loadable<any[]>;
export const selectLoginHistory = (s: Record<string, any>) => s.account.history as Loadable<any[]>;
export default slice.reducer;
