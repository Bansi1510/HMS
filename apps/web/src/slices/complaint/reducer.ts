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
import {
  fetchComplaint,
  fetchComplaintRefs,
  fetchComplaints,
  fetchComplaintSummary,
} from './thunk';

interface State {
  list: Loadable<ListData>;
  summary: Loadable<any>;
  detail: Loadable<any>;
  refs: { hostelId: string; staff: any[]; rooms: any[] };
}
const initialState: State = {
  list: loadable(emptyList()),
  summary: loadable(null),
  detail: loadable(null),
  refs: { hostelId: '', staff: [], rooms: [] },
};
const slice = createSlice({
  name: 'complaint',
  initialState,
  reducers: {
    clearComplaint: (s) => {
      s.detail = loadable(null);
    },
  },
  extraReducers: (b) =>
    b
      .addCase(fetchComplaints.pending, (s) => onPending(s.list))
      .addCase(fetchComplaints.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchComplaints.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchComplaintSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchComplaint.pending, (s) => onPending(s.detail))
      .addCase(fetchComplaint.fulfilled, (s, a) => onFulfilled(s.detail, a.payload))
      .addCase(fetchComplaint.rejected, (s, a) => onRejected(s.detail, a.payload))
      .addCase(fetchComplaintRefs.fulfilled, (s, a) => {
        s.refs = a.payload;
      }),
});
export const { clearComplaint } = slice.actions;
export const selectComplaints = (s: Record<string, any>) => s.complaint.list as Loadable<ListData>;
export const selectComplaintSummary = (s: Record<string, any>) =>
  s.complaint.summary as Loadable<any>;
export const selectComplaint = (s: Record<string, any>) => s.complaint.detail as Loadable<any>;
export const selectComplaintRefs = (s: Record<string, any>) => s.complaint.refs as State['refs'];
export default slice.reducer;
