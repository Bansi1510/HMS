# Web data layer: Redux Toolkit, one thunk file per feature

Same structure as the college ERP (`slices/<feature>/thunk.js` + `reducer.js`, API calls in a helper layer).

```
src/
  service/<feature>.service.ts   plain API calls (fetch via lib/api). No Redux in here.
  slices/<feature>/thunk.ts      createAsyncThunk wrappers (apiThunk) that call the service
  slices/<feature>/reducer.ts    createSlice + extraReducers; `export default slice.reducer`; typed selectors
  store/index.ts                 auto-registers every slices/*/reducer.ts (folder name = state key)
  store/helpers.ts               apiThunk, Loadable helpers, ApiFailure
  store/hooks.ts                 useAppDispatch / useAppSelector
  hooks/useOptions.ts            dropdown options (slices/options)
```

Rules
1. **Components never call `api()` or `fetch` directly.** They dispatch thunks. (`lib/api.ts` is used only by `service/*`.)
2. One feature = one folder in `slices/` with its own `thunk.ts` and `reducer.ts`.
3. Thunks are made with `apiThunk(type, (arg) => service.call(arg))`; a rejection is always an `ApiFailure {status, code, message, details}`.
4. Reads: keep the result in the slice (`Loadable<T>`), fetch in a `useEffect`, show `Skeleton` / `ErrorState` from `status`.
5. Writes: `dispatch(thunk(body)).unwrap().then(...).catch((e) => toast('error', errMsg(e)))`, then re-dispatch the list thunk.
6. Per-feature state is cleared on sign-out / organization switch by `RESET_STORE` (see `store/index.ts`).
7. Reference implementation: `service/leave.service.ts`, `slices/leave/*`, `pages/attendance/Leaves.tsx`.
