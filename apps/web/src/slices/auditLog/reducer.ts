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
import { fetchAuditFacets, fetchAuditLogs } from './thunk';

interface Facets {
  entities: string[];
  actions: string[];
}
const slice = createSlice({
  name: 'auditLog',
  initialState: {
    list: loadable(emptyList()) as Loadable<ListData>,
    facets: { entities: [], actions: [] } as Facets,
  },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchAuditLogs.pending, (s) => onPending(s.list))
      .addCase(fetchAuditLogs.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchAuditLogs.rejected, (s, a) => onRejected(s.list, a.payload))
      .addCase(fetchAuditFacets.fulfilled, (s, a) => {
        s.facets = a.payload as Facets;
      }),
});
export const selectAuditLogs = (s: Record<string, any>) => s.auditLog.list as Loadable<ListData>;
export const selectAuditFacets = (s: Record<string, any>) => s.auditLog.facets as Facets;
export default slice.reducer;
