import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchDashboard } from './thunk';

interface State {
  data: Loadable<any>;
}
const initialState: State = { data: loadable(null) };
const slice = createSlice({
  name: 'dashboard',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchDashboard.pending, (s) => onPending(s.data))
      .addCase(fetchDashboard.fulfilled, (s, a) => onFulfilled(s.data, a.payload))
      .addCase(fetchDashboard.rejected, (s, a) => onRejected(s.data, a.payload)),
});
export const selectDashboard = (s: Record<string, any>) => s.dashboard.data as Loadable<any>;
export default slice.reducer;
