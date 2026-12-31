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
import { fetchAllocations, fetchFreeBeds } from './thunk';

interface State {
  list: Loadable<ListData>;
  latest: string;
  freeBeds: Loadable<any[]>;
  freeBedsKey: string | null;
}
const initialState: State = {
  list: loadable(emptyList()),
  latest: '',
  freeBeds: loadable<any[]>([]),
  freeBedsKey: null,
};
const slice = createSlice({
  name: 'allocation',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchAllocations.pending, (s, a) => {
        s.latest = a.meta.requestId;
        onPending(s.list);
      })
      .addCase(fetchAllocations.fulfilled, (s, a) => {
        if (s.latest === a.meta.requestId) onFulfilled(s.list, a.payload);
      })
      .addCase(fetchAllocations.rejected, (s, a) => {
        if (s.latest === a.meta.requestId) onRejected(s.list, a.payload);
      })
      .addCase(fetchFreeBeds.pending, (s, a) => {
        if (s.freeBedsKey !== a.meta.arg) s.freeBeds.data = [];
        s.freeBedsKey = a.meta.arg;
        onPending(s.freeBeds);
      })
      .addCase(fetchFreeBeds.fulfilled, (s, a) => {
        if (s.freeBedsKey === a.payload.hostelId) onFulfilled(s.freeBeds, a.payload.rows);
      })
      .addCase(fetchFreeBeds.rejected, (s, a) => {
        if (s.freeBedsKey === a.meta.arg) onRejected(s.freeBeds, a.payload);
      }),
});
type Root = Record<string, any>;
export const selectAllocations = (s: Root) => s.allocation.list as Loadable<ListData>;
export const selectFreeBeds = (s: Root) => s.allocation.freeBeds as Loadable<any[]>;
export default slice.reducer;
