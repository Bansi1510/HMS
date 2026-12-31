// Adapts a slice Loadable to the small {isLoading,isError,...} shape the platform pages render from.
import { ApiError } from '../lib/api';
import type { Loadable } from '../store/helpers';

export function asQuery<T>(l: Loadable<T | null>, refetch: () => void, keep = false) {
  const e = l.error;
  return {
    data: (l.data ?? undefined) as T | undefined,
    isLoading: l.status === 'idle' || (l.status === 'loading' && (!keep || l.data === null)),
    isFetching: l.status === 'loading',
    isError: l.status === 'error',
    error: e ? new ApiError(e.status, e.code, e.message, e.details) : undefined,
    refetch,
  };
}
