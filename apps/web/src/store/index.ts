// Redux store. Every `slices/<feature>/reducer.ts` is picked up automatically (the folder name is the state key),
// so adding a feature never means editing this file.
import { configureStore, combineReducers, type Reducer } from '@reduxjs/toolkit';

const modules = import.meta.glob('../slices/*/reducer.ts', { eager: true }) as Record<
  string,
  { default: Reducer }
>;
const reducers: Record<string, Reducer> = {};
for (const [path, mod] of Object.entries(modules)) {
  const key = path.split('/').slice(-2, -1)[0];
  reducers[key] = mod.default;
}
const appReducer = combineReducers(reducers);
/** Signing out / switching organization clears every slice so nothing leaks between tenants. */
export const RESET_STORE = 'app/resetStore';
const rootReducer: Reducer = (state, action) =>
  appReducer(action.type === RESET_STORE ? undefined : state, action);

export const store = configureStore({
  reducer: rootReducer,
  middleware: (g) => g({ serializableCheck: false }),
});
export type RootState = Record<string, any>;
export type AppDispatch = typeof store.dispatch;
