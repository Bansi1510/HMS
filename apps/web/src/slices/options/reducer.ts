import { createSlice } from '@reduxjs/toolkit';
import { fetchOptions } from './thunk';

interface Entry {
  rows: any[];
  status: 'loading' | 'ready' | 'error';
}
const slice = createSlice({
  name: 'options',
  initialState: { byPath: {} as Record<string, Entry> },
  reducers: {
    /** Drop a cached list after it changed (e.g. a hostel was added). */
    invalidateOptions(s, a: { payload: string | undefined }) {
      if (a.payload) delete s.byPath[a.payload];
      else s.byPath = {};
    },
  },
  extraReducers: (b) =>
    b
      .addCase(fetchOptions.pending, (s, a) => {
        s.byPath[a.meta.arg] = { rows: s.byPath[a.meta.arg]?.rows || [], status: 'loading' };
      })
      .addCase(fetchOptions.fulfilled, (s, a) => {
        s.byPath[a.payload.path] = { rows: a.payload.rows, status: 'ready' };
      })
      .addCase(fetchOptions.rejected, (s, a) => {
        s.byPath[a.meta.arg] = { rows: [], status: 'error' };
      }),
});
export const { invalidateOptions } = slice.actions;
export default slice.reducer;
