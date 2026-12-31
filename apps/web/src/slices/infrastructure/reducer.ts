import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchHostel } from './thunk';

const slice = createSlice({
  name: 'infrastructure',
  initialState: { hostel: loadable<any>(null) },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchHostel.pending, (s) => {
        s.hostel.data = null;
        onPending(s.hostel);
      })
      .addCase(fetchHostel.fulfilled, (s, a) => onFulfilled(s.hostel, a.payload))
      .addCase(fetchHostel.rejected, (s, a) => onRejected(s.hostel, a.payload)),
});
export const selectHostel = (s: Record<string, any>) => s.infrastructure.hostel as Loadable<any>;
export default slice.reducer;
