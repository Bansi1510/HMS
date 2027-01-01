import { createSlice } from '@reduxjs/toolkit';
import {
  emptyList,
  loadable,
  onFulfilled,
  onPending,
  onRejected,
  type ListData,
  type Loadable,
} from '../../store/helpers';
import { fetchMaintenance, fetchMaintenanceRefs, fetchMaintenanceSummary } from './thunk';

interface State {
  list: Loadable<ListData>;
  summary: Loadable<any>;
  refs: { hostelId: string; staff: any[]; rooms: any[]; complaints: any[] };
}
const initialState: State = {
  list: loadable(emptyList()),
  summary: loadable(null),
  refs: { hostelId: '', staff: [], rooms: [], complaints: [] },
};
const slice = createSlice({
  name: 'maintenance',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMaintenance.pending, (s) => onPending(s.list))
      .addCase(fetchMaintenance.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchMaintenance.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchMaintenanceSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchMaintenanceRefs.fulfilled, (s, a) => {
        s.refs = a.payload;
      }),
});
export const selectMaintenance = (s: Record<string, any>) =>
  s.maintenance.list as Loadable<ListData>;
export const selectMaintenanceSummary = (s: Record<string, any>) =>
  s.maintenance.summary as Loadable<any>;
export const selectMaintenanceRefs = (s: Record<string, any>) =>
  s.maintenance.refs as State['refs'];
export default slice.reducer;
