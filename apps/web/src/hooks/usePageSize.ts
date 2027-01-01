import { useSyncExternalStore } from 'react';

/** Rows per page, chosen in the grid pager and remembered in this browser. */
const KEY = 'hms.pageSize';
export const PAGE_SIZES = [10, 25, 50, 100];
const listeners = new Set<() => void>();
const read = () => {
  const n = Number(localStorage.getItem(KEY));
  return PAGE_SIZES.includes(n) ? n : 10;
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function usePageSize(): [number, (n: number) => void] {
  const size = useSyncExternalStore(subscribe, read, () => 10);
  return [
    size,
    (n: number) => {
      localStorage.setItem(KEY, String(n));
      listeners.forEach((f) => f());
    },
  ];
}
