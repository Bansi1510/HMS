import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { checkDependents } from '../../slices/dependents/thunk';
import { selectDependents } from '../../slices/dependents/reducer';
import type { Dependent } from '../../service/dependents.service';
import { Icon } from './Icon';
import { errMsg } from './Common';

export interface DeleteTarget {
  id: string;
  name?: string;
}

function DependentList({ items, singular }: { items: Dependent[]; singular: string }) {
  return (
    <>
      <p className="text-sm">
        This {singular} still has data linked to it. Delete that data first, then delete this{' '}
        {singular}.
      </p>
      <ul className="mt-3 space-y-1.5 rounded-lg border border-line bg-page p-3 text-sm">
        {items.map((d) => (
          <li key={d.label} className="flex items-center gap-2">
            <span className="grid h-5 min-w-[1.5rem] place-items-center rounded-full bg-warning/15 px-1.5 text-xs font-semibold text-warning">
              {d.count}
            </span>
            <span>{d.label}</span>
            {d.permanent && <span className="text-xs text-muted">(kept for audit)</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Centered delete confirmation that first checks what is still linked to the record.
 * Blocked: lists the linked data (delete that first). Clear: asks to confirm, then runs `onDelete`.
 * A 409 HAS_DEPENDENTS from the delete call itself also switches to the blocked view.
 */
export function DeleteDialog({
  target,
  entity,
  singular,
  platform,
  onDelete,
  onDeleted,
  onClose,
  note,
}: {
  target: DeleteTarget | null;
  /** Registry key on the API, e.g. "hostel", "room_type". */
  entity: string;
  /** Human name shown in the text, e.g. "room type". */
  singular: string;
  platform?: boolean;
  onDelete: (id: string) => Promise<unknown>;
  onDeleted?: () => void;
  onClose: () => void;
  note?: string;
}) {
  const dispatch = useAppDispatch();
  const state = useAppSelector(selectDependents);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<Dependent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = target?.id;

  useEffect(() => {
    setBlocked(null);
    setError(null);
    setBusy(false);
    if (id) dispatch(checkDependents({ entity, id, platform }));
  }, [dispatch, entity, id, platform]);
  useEffect(() => {
    if (!id) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [id, onClose]);
  if (!target) return null;

  const loading = state.status === 'loading' || state.status === 'idle';
  const items = blocked ?? (state.data && !state.data.canDelete ? state.data.dependents : null);
  const label = target.name ? `“${target.name}”` : `this ${singular}`;

  const confirm = () => {
    setBusy(true);
    setError(null);
    onDelete(target.id)
      .then(() => {
        onDeleted?.();
        onClose();
      })
      .catch((e: any) => {
        if (e?.code === 'HAS_DEPENDENTS' && Array.isArray(e.details)) setBlocked(e.details);
        else setError(errMsg(e));
      })
      .finally(() => setBusy(false));
  };

  return (
    <div
      className="fixed inset-0 z-[1060] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`Delete ${singular}`}
        className="card w-full max-w-md overflow-hidden"
      >
        <div className="flex items-start gap-3 p-5">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
              items ? 'bg-warning/15 text-warning' : 'bg-danger/10 text-danger'
            }`}
          >
            <Icon name={items ? 'alert' : 'trash'} size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <h5 className="text-base">
              {items ? `Cannot delete ${singular} yet` : `Delete ${singular}?`}
            </h5>
            <div className="mt-2">
              {loading && !blocked ? (
                <p className="text-sm text-muted">Checking linked data…</p>
              ) : state.status === 'error' && !blocked ? (
                <p className="text-sm text-danger">{state.error?.message ?? 'Check failed'}</p>
              ) : items ? (
                <>
                  <p className="mb-2 text-sm font-medium">{label}</p>
                  <DependentList items={items} singular={singular} />
                </>
              ) : (
                <>
                  <p className="text-sm">
                    Delete {label}? {note ?? 'This cannot be undone.'}
                  </p>
                  {error && <p className="mt-2 text-sm text-danger">{error}</p>}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button className="btn-light" onClick={onClose}>
            {items || state.status === 'error' ? 'Close' : 'Cancel'}
          </button>
          {!items && state.status === 'ready' && (
            <button className="btn-danger" disabled={busy} onClick={confirm}>
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
