import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchMessMenu } from './thunk';

interface State {
  menu: Loadable<any>;
}
const initialState: State = { menu: loadable(null) };
const slice = createSlice({
  name: 'messMenu',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchMessMenu.pending, (s) => {
        s.menu.data = null;
        onPending(s.menu);
      })
      .addCase(fetchMessMenu.fulfilled, (s, a) => onFulfilled(s.menu, a.payload))
      .addCase(fetchMessMenu.rejected, (s, a) => onRejected(s.menu, a.payload)),
});
export const selectMessMenu = (s: Record<string, any>) => s.messMenu.menu as Loadable<any>;
export default slice.reducer;
