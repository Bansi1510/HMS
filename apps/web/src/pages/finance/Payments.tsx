import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Grid } from '../../components/ui/Grid';
import { api, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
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
  const go = useMutation({
    mutationFn: () =>
      api<any>('/fees/payments', {
        body: {
          studentId: student.id,
          amount: Number(amount),
          mode,
          ...(invoice ? { invoiceId: invoice.id } : {}),
          ...(ref ? { reference: ref } : {}),
        },
      }),
    onSuccess: (r) => {
      toast('success', `Received — receipt ${r.receipt_no}`);
      onDone();
      onClose();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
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
            disabled={go.isPending || !student || !(Number(amount) > 0)}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : 'Record payment'}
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
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
            {MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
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
  const go = useMutation({
    mutationFn: () =>
      api<any>(`/fees/payments/${pay.id}/refund`, { body: { amount: Number(amount), reason } }),
    onSuccess: (r) => {
      toast('success', `Refunded — receipt ${r.receipt_no}`);
      onDone();
      onClose();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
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
            disabled={go.isPending || !(Number(amount) > 0) || reason.trim().length < 5}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : 'Refund'}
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
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [collect, setCollect] = useState(false);
  const [refund, setRefund] = useState<any>(null);
  const q = useQuery({
    queryKey: ['fee-payments', page, search, kind, from, to],
    queryFn: () =>
      api<{ rows: any[]; meta: any }>(
        `/fees/payments${qs({ page, limit: 10, q: search, kind, from, to })}`,
      ),
    placeholderData: (x) => x,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['fee-payments'] });
    void qc.invalidateQueries({ queryKey: ['fee-invoices'] });
  };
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
          <select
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
          </select>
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
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.rows.length ? (
          <Empty title="No payments found" />
        ) : (
          <>
            <Grid
              label="Fee payments"
              rows={q.data.rows}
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
            />
            <Pagination
              page={q.data.meta.page}
              limit={q.data.meta.limit}
              total={q.data.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {collect && <CollectModal onClose={() => setCollect(false)} onDone={refresh} />}
      {refund && <Refund pay={refund} onClose={() => setRefund(null)} onDone={refresh} />}
    </>
  );
}
