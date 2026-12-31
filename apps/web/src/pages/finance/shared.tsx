import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../../lib/api';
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
}: {
  label: ReactNode;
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
  const go = useMutation({
    mutationFn: () =>
      api(path, {
        body: { ...(text.trim() || required ? { [field]: text.trim() } : {}), ...extra },
      }),
    onSuccess: () => {
      toast('success', 'Done');
      setOpen(false);
      setText('');
      onDone();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <>
      <button
        className={`btn-light btn-sm ${danger ? 'text-danger' : ''}`}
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
                disabled={go.isPending || (required && text.trim().length < min)}
                onClick={() => go.mutate()}
              >
                {go.isPending ? <Spinner /> : 'Confirm'}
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
