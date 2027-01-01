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
import { fetchAssetHistory, fetchAssetRefs, fetchAssets, fetchAssetsSummary } from './thunk';

interface State {
  list: Loadable<ListData>;
  summary: Loadable<any>;
  history: Loadable<any[]>;
  refs: { hostelId: string; rooms: any[]; staff: any[]; vendors: any[] };
}
const initialState: State = {
  list: loadable(emptyList()),
  summary: loadable(null),
  history: loadable([]),
  refs: { hostelId: '', rooms: [], staff: [], vendors: [] },
};
const slice = createSlice({
  name: 'asset',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchAssets.pending, (s) => onPending(s.list))
      .addCase(fetchAssets.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchAssets.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchAssetsSummary.fulfilled, (s, a) => onFulfilled(s.summary, a.payload))
      .addCase(fetchAssetHistory.pending, (s) => onPending(s.history))
      .addCase(fetchAssetHistory.fulfilled, (s, a) => onFulfilled(s.history, a.payload))
      .addCase(fetchAssetHistory.rejected, (s, a) => onRejected(s.history, a.payload))
      .addCase(fetchAssetRefs.fulfilled, (s, a) => {
        s.refs = a.payload;
      }),
});
export const selectAssets = (s: Record<string, any>) => s.asset.list as Loadable<ListData>;
export const selectAssetsSummary = (s: Record<string, any>) => s.asset.summary as Loadable<any>;
export const selectAssetHistory = (s: Record<string, any>) => s.asset.history as Loadable<any[]>;
export const selectAssetRefs = (s: Record<string, any>) => s.asset.refs as State['refs'];
export default slice.reducer;
