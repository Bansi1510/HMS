import { createSlice } from '@reduxjs/toolkit';

// Stateless: NoteAction only needs the thunk; the slice exists so the feature has its own reducer folder.
const slice = createSlice({ name: 'noteAction', initialState: {}, reducers: {} });
export default slice.reducer;
