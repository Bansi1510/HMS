import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { searchIcons } from './thunk';

const initialState: { results: Loadable<string[] | null> } = {
  results: loadable<string[] | null>(null),
};
const slice = createSlice({
  name: 'iconify',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(searchIcons.pending, (s) => onPending(s.results))
      .addCase(searchIcons.fulfilled, (s, a) => onFulfilled(s.results, a.payload))
      .addCase(searchIcons.rejected, (s, a) => onRejected(s.results, a.payload)),
});
export const selectIconResults = (s: Record<string, any>) =>
  s.iconify.results as Loadable<string[] | null>;
export default slice.reducer;
