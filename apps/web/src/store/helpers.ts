// Shared building blocks for every slice (same idea as the college ERP's slices/*/thunk.js + reducer.js pairs).
import { createAsyncThunk, type AsyncThunk } from '@reduxjs/toolkit';
import { ApiError } from '../lib/api';

/** What a rejected thunk carries (plain data, so it is safe to keep in Redux). */
export interface ApiFailure {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}
export const toFailure = (e: unknown): ApiFailure =>
  e instanceof ApiError
    ? { status: e.status, code: e.code, message: e.message, details: e.details }
    : {
        status: 0,
        code: 'ERROR',
        message: e instanceof Error ? e.message : 'Something went wrong',
      };

/**
 * createAsyncThunk whose rejection is always an ApiFailure.
 *   export const fetchLeaves = apiThunk('leave/fetchAll', (q: LeaveQuery) => leaveService.list(q));
 * In a component:  dispatch(fetchLeaves(q)).unwrap().catch((e) => toast('error', e.message))
 */
export function apiThunk<Arg = void, Ret = unknown>(
  type: string,
  call: (arg: Arg) => Promise<Ret>,
): AsyncThunk<Ret, Arg, { rejectValue: ApiFailure }> {
  return createAsyncThunk<Ret, Arg, { rejectValue: ApiFailure }>(
    type,
    async (arg, { rejectWithValue }) => {
      try {
        return await call(arg);
      } catch (e) {
        return rejectWithValue(toFailure(e));
      }
    },
  );
}

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
/** Standard shape for a fetched resource. */
export interface Loadable<T> {
  data: T;
  status: LoadStatus;
  error: ApiFailure | null;
}
export const loadable = <T>(data: T): Loadable<T> => ({ data, status: 'idle', error: null });
/** Reducer case helpers: wire one fetch thunk to a Loadable field. */
export const onPending = <T>(s: Loadable<T>) => {
  s.status = 'loading';
  s.error = null;
};
export const onFulfilled = <T>(s: Loadable<T>, data: T) => {
  s.status = 'ready';
  s.data = data;
};
export const onRejected = <T>(s: Loadable<T>, error?: ApiFailure) => {
  s.status = 'error';
  s.error = error || { status: 0, code: 'ERROR', message: 'Something went wrong' };
};
export interface ListData<T = any> {
  rows: T[];
  meta: { page: number; limit: number; total: number; [k: string]: any } | null;
}
export const emptyList = <T = any>(): ListData<T> => ({ rows: [], meta: null });
