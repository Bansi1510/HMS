import { useCallback, useRef, useState } from 'react';

/** Runs an async action (usually `dispatch(thunk(arg)).unwrap()`), tracking `isPending`. */
export function useAction<V = void, R = unknown>(
  fn: (v: V) => Promise<R>,
  cb: { onSuccess?: (r: R, v: V) => void; onError?: (e: unknown) => void } = {},
) {
  const [isPending, setPending] = useState(false);
  const ref = useRef({ fn, cb });
  ref.current = { fn, cb };
  const mutate = useCallback((v: V, o?: { onSuccess?: (r: R, v: V) => void }) => {
    setPending(true);
    ref.current
      .fn(v)
      .then((r) => {
        setPending(false);
        ref.current.cb.onSuccess?.(r, v);
        o?.onSuccess?.(r, v);
      })
      .catch((e) => {
        setPending(false);
        ref.current.cb.onError?.(e);
      });
  }, []);
  return { mutate, isPending };
}
