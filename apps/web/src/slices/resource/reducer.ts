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
import { fetchResource } from './thunk';

interface Entry {
  list: Loadable<ListData>;
  latest: string;
}
const slice = createSlice({
  name: 'resource',
  initialState: { byPath: {} as Record<string, Entry> },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchResource.pending, (s, a) => {
        const e = (s.byPath[a.meta.arg.path] ||= { list: loadable(emptyList()), latest: '' });
        e.latest = a.meta.requestId;
        onPending(e.list);
      })
      .addCase(fetchResource.fulfilled, (s, a) => {
        const e = s.byPath[a.meta.arg.path];
        if (e && e.latest === a.meta.requestId)
          onFulfilled(e.list, { rows: a.payload.rows, meta: a.payload.meta });
      })
      .addCase(fetchResource.rejected, (s, a) => {
        const e = s.byPath[a.meta.arg.path];
        if (e && e.latest === a.meta.requestId) onRejected(e.list, a.payload);
      }),
});
export const selectResource = (path: string) => (s: Record<string, any>) =>
  s.resource.byPath[path]?.list as Loadable<ListData> | undefined;
export default slice.reducer;
