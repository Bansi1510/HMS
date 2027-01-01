import { useState, type ReactNode } from 'react';
import { useAppDispatch } from '../../store/hooks';
import { postNote } from '../../slices/noteAction/thunk';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Field, Spinner, errMsg } from '../../components/ui/Common';

export { inr, StudentPicker } from '../allocation/Allocations';
export const MODES = ['cash', 'upi', 'bank', 'cheque', 'card'];
export const day = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
export const tone = (s: string) =>
  (
    ({
      open: 'warning',
      partial: 'info',
      paid: 'success',
      cancelled: 'muted',
      invoiced: 'info',
      waived: 'muted',
      pending: 'warning',
      approved: 'success',
      rejected: 'danger',
      payment: 'success',
      refund: 'info',
      expense: 'warning',
    }) as Record<string, any>
  )[s] || 'muted';

/** A button that asks for a reason / note, then POSTs it (cancel invoice, waive fine, reject expense, refund note). */
export function NoteAction({
  label,
  title,
  path,
  min = 5,
  required = true,
  field = 'reason',
  onDone,
  danger,
  extra,
  tip,
}: {
  label: ReactNode;
  /** Tooltip / accessible name for the button when its label is an icon. */
  tip?: string;
  title: string;
  path: string;
  min?: number;
  required?: boolean;
  field?: string;
  onDone: () => void;
  danger?: boolean;
  extra?: Record<string, any>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(
      postNote({
        path,
        body: { ...(text.trim() || required ? { [field]: text.trim() } : {}), ...extra },
      }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Done');
        setOpen(false);
        setText('');
        onDone();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <>
      <button
        className={`btn-light btn-sm ${danger ? 'text-danger' : ''}${tip ? ' btn-icon' : ''}`}
        title={tip}
        aria-label={tip}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={title}
          footer={
            <>
              <button className="btn-light" onClick={() => setOpen(false)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || (required && text.trim().length < min)}
                onClick={go}
              >
                {busy ? <Spinner /> : 'Confirm'}
              </button>
            </>
          }
        >
          <Field label={field === 'note' ? 'Note' : 'Reason'} required={required}>
            <input
              className="input"
              maxLength={300}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
