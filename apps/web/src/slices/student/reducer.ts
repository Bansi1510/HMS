import { createSlice } from '@reduxjs/toolkit';

// Student list pages use the generic `resource` slice; admission actions are fire-and-refresh,
// so this slice holds no data (kept so every feature has the same thunk/reducer pair).
const slice = createSlice({ name: 'student', initialState: {}, reducers: {} });
export default slice.reducer;
