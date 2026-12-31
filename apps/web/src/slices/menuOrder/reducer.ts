import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchMenuOrder } from './thunk';

const slice = createSlice({
  name: 'menuOrder',
  initialState: { tree: loadable<any[]>([]) },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMenuOrder.pending, (s) => onPending(s.tree))
      .addCase(fetchMenuOrder.fulfilled, (s, a) => onFulfilled(s.tree, a.payload))
      .addCase(fetchMenuOrder.rejected, (s, a) => onRejected(s.tree, a.payload)),
});
export const selectMenuOrder = (s: Record<string, any>) => s.menuOrder.tree as Loadable<any[]>;
export default slice.reducer;
