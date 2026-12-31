// Small UI helpers shared by the admin/auth pages (hooks only; no API access here).
import { useCallback, useState } from 'react';
import { useAppDispatch } from '../../store/hooks';
import { useToast } from '../../components/ui/Toast';
import { errMsg } from '../../components/ui/Common';
import type { Loadable } from '../../store/helpers';

/** True until the first data has arrived (a refetch with data already on screen is not "loading"). */
export const firstLoad = (l: Loadable<any>, hasData: boolean) =>
  l.status === 'idle' || (l.status === 'loading' && !hasData);

/**
 * Runs a thunk, toasts the error, tracks `pending`:
 *   const save = useAction();  save.run(saveBranch(body), () => { toast('success', 'Saved'); reload(); });
 */
export function useAction() {
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);
  const run = useCallback(
    (action: any, ok?: (r: any) => void, fail?: (e: unknown) => void) => {
      setPending(true);
      return dispatch(action)
        .unwrap()
        .then((r: any) => ok?.(r))
        .catch((e: unknown) => {
          toast('error', errMsg(e));
          fail?.(e);
        })
        .finally(() => setPending(false));
    },
    [dispatch, toast],
  );
  return { run, pending };
}
