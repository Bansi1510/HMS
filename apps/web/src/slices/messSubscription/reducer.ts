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
import { fetchMessSubscriptions } from './thunk';

interface State {
  list: Loadable<ListData>;
}
const initialState: State = { list: loadable(emptyList()) };
const slice = createSlice({
  name: 'messSubscription',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMessSubscriptions.pending, (s) => onPending(s.list))
      .addCase(fetchMessSubscriptions.fulfilled, (s, a) => onFulfilled(s.list, a.payload))
      .addCase(fetchMessSubscriptions.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectMessSubscriptions = (s: Record<string, any>) =>
  s.messSubscription.list as Loadable<ListData>;
export default slice.reducer;
