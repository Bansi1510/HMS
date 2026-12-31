import { createSlice } from '@reduxjs/toolkit';

// Expense lists/forms are rendered by the generic Resource page; this slice only owns the approve action.
const slice = createSlice({ name: 'expense', initialState: {}, reducers: {} });
export default slice.reducer;
