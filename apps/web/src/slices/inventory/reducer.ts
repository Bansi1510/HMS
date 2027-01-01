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
import { fetchItems, fetchItemsSummary, fetchMovements } from './thunk';

interface State {
  items: Loadable<ListData>;
  summary: Loadable<any>;
  movements: Loadable<ListData>;
}
const initialState: State = {
  items: loadable(emptyList()),
  summary: loadable(null),
  movements: loadable(emptyList()),
};
const slice = createSlice({
  name: 'inventory',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchItems.pending, (s) => onPending(s.items))
      .addCase(fetchItems.fulfilled, (s, a) => onFulfilled(s.items, a.payload))
      .addCase(fetchItems.rejected, (s, a) => onRejected(s.items, a.payload))
      .addCase(fetchItemsSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchMovements.pending, (s) => onPending(s.movements))
      .addCase(fetchMovements.fulfilled, (s, a) => onFulfilled(s.movements, a.payload))
      .addCase(fetchMovements.rejected, (s, a) => onRejected(s.movements, a.payload)),
});
export const selectItems = (s: Record<string, any>) => s.inventory.items as Loadable<ListData>;
export const selectItemsSummary = (s: Record<string, any>) => s.inventory.summary as Loadable<any>;
export const selectMovements = (s: Record<string, any>) =>
  s.inventory.movements as Loadable<ListData>;
export default slice.reducer;
