import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchOptions } from '../slices/options/thunk';

/** Dropdown options from a list endpoint, fetched once and kept in the `options` slice. */
export function useOptions(path: string, label: (r: any) => string) {
  const dispatch = useAppDispatch();
  const entry = useAppSelector((s) => s.options?.byPath[path]);
  useEffect(() => {
    if (!entry) void dispatch(fetchOptions(path));
  }, [dispatch, path, entry]);
  const rows: any[] = entry?.rows ?? [];
  return {
    rows,
    opts: rows.map((r) => ({ value: r.id as string, label: label(r) })),
    loading: !entry || entry.status === 'loading',
  };
}
