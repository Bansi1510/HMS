import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import type { DependentsResult } from '../../service/dependents.service';
import { checkDependents } from './thunk';

const initialState: { result: Loadable<DependentsResult | null> } = {
  result: loadable<DependentsResult | null>(null),
};
const slice = createSlice({
  name: 'dependents',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(checkDependents.pending, (s) => {
        s.result.data = null;
        onPending(s.result);
      })
      .addCase(checkDependents.fulfilled, (s, a) => onFulfilled(s.result, a.payload))
      .addCase(checkDependents.rejected, (s, a) => onRejected(s.result, a.payload)),
});
export const selectDependents = (s: Record<string, any>) =>
  s.dependents.result as Loadable<DependentsResult | null>;
export default slice.reducer;
