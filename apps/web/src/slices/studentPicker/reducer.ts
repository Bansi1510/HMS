import { createSlice } from '@reduxjs/toolkit';
import { searchStudents } from './thunk';

interface Entry {
  rows: any[];
  status: 'loading' | 'ready' | 'error';
}
const key = (q: string, status: string) => `${status}|${q}`;
const slice = createSlice({
  name: 'studentPicker',
  initialState: { byKey: {} as Record<string, Entry> },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(searchStudents.pending, (s, a) => {
        const k = key(a.meta.arg.q, a.meta.arg.status);
        if (!s.byKey[k]) s.byKey[k] = { rows: [], status: 'loading' };
      })
      .addCase(searchStudents.fulfilled, (s, a) => {
        s.byKey[key(a.payload.q, a.payload.status)] = { rows: a.payload.rows, status: 'ready' };
      })
      .addCase(searchStudents.rejected, (s, a) => {
        s.byKey[key(a.meta.arg.q, a.meta.arg.status)] = { rows: [], status: 'error' };
      }),
});
export const selectPicked = (q: string, status: string) => (s: Record<string, any>) =>
  s.studentPicker.byKey[key(q, status)] as Entry | undefined;
export default slice.reducer;
