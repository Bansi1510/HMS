import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { collectPayment, fetchPayments, refundPayment } from '../../slices/payment/thunk';
import { selectPayments } from '../../slices/payment/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { MODES, StudentPicker, day, inr, tone } from './shared';

/** Collect a fee payment (optionally pinned to one invoice). Spread over the oldest dues first by the server. */
export function CollectModal({
  student: s0,
  invoice,
  onClose,
  onDone,
}: {
  student?: any;
  invoice?: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [student, setStudent] = useState<any>(s0 ?? null);
  const [amount, setAmount] = useState(invoice ? String(invoice.balance) : '');
  const [mode, setMode] = useState('cash');
  const [ref, setRef] = useState('');
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(
      collectPayment({
        studentId: student.id,
        amount: Number(amount),
        mode,
        ...(invoice ? { invoiceId: invoice.id } : {}),
        ...(ref ? { reference: ref } : {}),
      }),
    )
      .unwrap()
      .then((r: any) => {
        toast('success', `Received — receipt ${r.receipt_no}`);
        onDone();
        onClose();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Collect payment"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            disabled={busy || !student || !(Number(amount) > 0)}
            onClick={go}
          >
            {busy ? <Spinner /> : 'Record payment'}
          </button>
        </>
      }
    >
      <Field label="Student" required>
        {s0 ? (
          <b>
            {s0.full_name} <span className="text-muted">{s0.admission_no}</span>
          </b>
        ) : (
          <StudentPicker value={student} onChange={setStudent} />
        )}
      </Field>
      {invoice && (
        <p className="mb-2 text-sm text-muted">
          Invoice {invoice.invoice_no} · balance <b className="text-ink">{inr(invoice.balance)}</b>
        </p>
      )}
      <Field label="Amount (₹)" required>
        <input
          className="input"
          type="number"
          min={0}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Mode">
          <Select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
            {MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </Field>
        <Field label="Reference">
          <input
            className="input"
            maxLength={100}
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            placeholder="UTR / cheque no."
          />
        </Field>
      </div>
      <p className="text-xs text-muted">
        Receipts are permanent: a mistake is corrected with a refund, never an edit.
      </p>
    </Modal>
  );
}

function Refund({ pay, onClose, onDone }: { pay: any; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(refundPayment({ id: pay.id, body: { amount: Number(amount), reason } }))
      .unwrap()
      .then((r: any) => {
        toast('success', `Refunded — receipt ${r.receipt_no}`);
        onDone();
        onClose();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Refund ${pay.receipt_no}`}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            disabled={busy || !(Number(amount) > 0) || reason.trim().length < 5}
            onClick={go}
          >
            {busy ? <Spinner /> : 'Refund'}
          </button>
        </>
      }
    >
      <p className="mb-2 text-sm text-muted">
        {pay.student_name} paid <b className="text-ink">{inr(pay.amount)}</b>. The refunded amount
        reopens the invoice(s) it paid.
      </p>
      <Field label="Amount (₹)" required>
        <input
          className="input"
          type="number"
          min={0}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      <Field label="Reason" required>
        <input
          className="input"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </Modal>
  );
}

export default function Payments() {
  const { can } = useAuth();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [collect, setCollect] = useState(false);
  const [refund, setRefund] = useState<any>(null);
  const list = useAppSelector(selectPayments);
  const load = useCallback(
    () => void dispatch(fetchPayments({ page, limit: pageSize, q: search, kind, from, to })),
    [dispatch, pageSize, page, search, kind, from, to],
  );
  useEffect(load, [load]);
  const refresh = load;
  return (
    <>
      <PageHeader
        title="Fee Payments"
        trail={['Finance']}
        actions={
          can('fee_payment.collect_payment') ? (
            <button className="btn-primary" onClick={() => setCollect(true)}>
              Collect payment
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search receipt, reference or student…"
            aria-label="Search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            className="input max-w-[10rem]"
            aria-label="Type"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Payments & refunds</option>
            <option value="payment">Payments</option>
            <option value="refund">Refunds</option>
          </Select>
          <input
            className="input max-w-[10rem]"
            type="date"
            aria-label="From"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <input
            className="input max-w-[10rem]"
            type="date"
            aria-label="To"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {list.status === 'loading' && !list.data.rows.length ? (
          <Skeleton />
        ) : list.status === 'error' ? (
          <ErrorState error={list.error} retry={load} />
        ) : !list.data.rows.length ? (
          <Empty title="No payments found" />
        ) : (
          <>
            <Grid
              label="Fee payments"
              rows={list.data.rows}
              columns={[
                { key: 'created_at', title: 'Date', render: (r: any) => day(r.created_at) },
                {
                  key: 'receipt_no',
                  title: 'Receipt',
                  render: (r: any) => <span className="font-mono text-xs">{r.receipt_no}</span>,
                },
                {
                  key: 'student',
                  title: 'Student',
                  render: (r: any) => (
                    <span>
                      <b>{r.student_name}</b> <span className="text-muted">{r.admission_no}</span>
                    </span>
                  ),
                },
                { key: 'hostel', title: 'Hostel', render: (r: any) => r.hostel_name || '—' },
                {
                  key: 'kind',
                  title: 'Type',
                  render: (r: any) => <Badge tone={tone(r.kind)}>{r.kind}</Badge>,
                },
                {
                  key: 'mode',
                  title: 'Mode',
                  render: (r: any) => `${r.mode}${r.reference ? ` · ${r.reference}` : ''}`,
                },
                {
                  key: 'amount',
                  title: 'Amount',
                  align: 'right',
                  render: (r: any) => `${r.kind === 'refund' ? '− ' : ''}${inr(r.amount)}`,
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      <button className="btn-light btn-sm" onClick={() => window.print()}>
                        Print
                      </button>
                      {r.kind === 'payment' && can('fee_payment.refund_payment') && (
                        <button
                          className="btn-light btn-sm text-danger"
                          onClick={() => setRefund(r)}
                        >
                          Refund
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
              paging={{
                onLimit: setPageSize,
                page: list.data.meta!.page,
                limit: list.data.meta!.limit,
                total: list.data.meta!.total,
                onPage: setPage,
              }}
            />
          </>
        )}
      </div>
      {collect && <CollectModal onClose={() => setCollect(false)} onDone={refresh} />}
      {refund && <Refund pay={refund} onClose={() => setRefund(null)} onDone={refresh} />}
    </>
  );
}
