import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchCatalogueAll, fetchCatalogueTree } from './thunk';

const initialState = { tree: loadable<any[]>([]), all: loadable<any[]>([]) };
const slice = createSlice({
  name: 'catalogue',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchCatalogueTree.pending, (s) => onPending(s.tree))
      .addCase(fetchCatalogueTree.fulfilled, (s, a) => onFulfilled(s.tree, a.payload))
      .addCase(fetchCatalogueTree.rejected, (s, a) => onRejected(s.tree, a.payload))
      .addCase(fetchCatalogueAll.pending, (s) => onPending(s.all))
      .addCase(fetchCatalogueAll.fulfilled, (s, a) => onFulfilled(s.all, a.payload))
      .addCase(fetchCatalogueAll.rejected, (s, a) => onRejected(s.all, a.payload)),
});
/** Active rights tree (Assign Rights page). */
export const selectCatalogueTree = (s: Record<string, any>) => s.catalogue.tree as Loadable<any[]>;
/** Everything including inactive rows (Catalogue management page). */
export const selectCatalogueAll = (s: Record<string, any>) => s.catalogue.all as Loadable<any[]>;
export default slice.reducer;
