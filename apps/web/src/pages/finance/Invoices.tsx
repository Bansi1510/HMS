import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createInvoice,
  fetchInvoice,
  fetchInvoices,
  generateInvoices,
} from '../../slices/invoice/thunk';
import { selectInvoice, selectInvoices } from '../../slices/invoice/reducer';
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
import { useOptions } from '../../hooks/useOptions';
import { NoteAction, StudentPicker, day, inr, tone } from './shared';
import { CollectModal } from './Payments';

const thisMonth = () => new Date().toISOString().slice(0, 7);
const plusDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function Generate({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const hostels = useOptions('/hostels', (r) => r.name);
  const [hostelId, setHostelId] = useState('');
  const [period, setPeriod] = useState(thisMonth());
  const [dueDate, setDueDate] = useState(plusDays(10));
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(generateInvoices({ hostelId, period, dueDate }))
      .unwrap()
      .then((r: any) => {
        toast(
          'success',
          `${r.created} invoice(s) created, ${r.skipped} skipped — billed ${inr(r.billed)}`,
        );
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
      title="Generate monthly invoices"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button className="btn-primary" disabled={busy || !hostelId || !period} onClick={go}>
            {busy ? <Spinner /> : 'Generate'}
          </button>
        </>
      }
    >
      <Field label="Hostel" required>
        <Select className="input" value={hostelId} onChange={(e) => setHostelId(e.target.value)}>
          <option value="">Select…</option>
          {hostels.opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Month" required>
          <input
            className="input"
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
        </Field>
        <Field label="Due date" required>
          <input
            className="input"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </Field>
      </div>
      <p className="text-xs text-muted">
        One invoice per checked-in student: room rent + the active monthly fee structures + open
        fines. Running it again skips students already billed for the month.
      </p>
    </Modal>
  );
}

function Create({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const cats = useOptions('/fees/categories', (r) => r.name);
  const [student, setStudent] = useState<any>(null);
  const [dueDate, setDueDate] = useState(plusDays(10));
  const [fines, setFines] = useState(true);
  const [lines, setLines] = useState([{ categoryId: '', description: '', amount: '' }]);
  const set = (i: number, k: string, v: string) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(
      createInvoice({
        studentId: student.id,
        dueDate,
        includeOpenFines: fines,
        lines: lines.map((l) => ({
          ...(l.categoryId ? { categoryId: l.categoryId } : {}),
          description: l.description,
          amount: Number(l.amount),
        })),
      }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Invoice issued');
        onDone();
        onClose();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  const bad =
    !student ||
    !dueDate ||
    lines.some((l) => l.description.trim().length < 2 || !(Number(l.amount) > 0));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="New invoice"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button className="btn-primary" disabled={busy || bad} onClick={go}>
            {busy ? <Spinner /> : 'Issue invoice'}
          </button>
        </>
      }
    >
      <Field label="Student" required>
        <StudentPicker value={student} onChange={setStudent} />
      </Field>
      <Field label="Due date" required>
        <input
          className="input max-w-[12rem]"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </Field>
      {lines.map((l, i) => (
        <div key={i} className="grid items-end gap-x-2 sm:grid-cols-[1fr_2fr_8rem_auto]">
          <Field label={i === 0 ? 'Category' : ''}>
            <Select
              className="input"
              value={l.categoryId}
              onChange={(e) => set(i, 'categoryId', e.target.value)}
            >
              <option value="">—</option>
              {cats.opts.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={i === 0 ? 'Description' : ''}>
            <input
              className="input"
              maxLength={200}
              value={l.description}
              onChange={(e) => set(i, 'description', e.target.value)}
            />
          </Field>
          <Field label={i === 0 ? 'Amount (₹)' : ''}>
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              value={l.amount}
              onChange={(e) => set(i, 'amount', e.target.value)}
            />
          </Field>
          <button
            className="btn-light btn-sm mb-3"
            disabled={lines.length === 1}
            aria-label="Remove line"
            onClick={() => setLines(lines.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      <button
        className="btn-light btn-sm"
        onClick={() => setLines([...lines, { categoryId: '', description: '', amount: '' }])}
      >
        + Add line
      </button>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={fines} onChange={(e) => setFines(e.target.checked)} />{' '}
        Include this student’s open fines
      </label>
    </Modal>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectInvoice);
  useEffect(() => {
    void dispatch(fetchInvoice(id));
  }, [dispatch, id]);
  const i = q.data?.id === id ? q.data : null;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={i ? `Invoice ${i.invoice_no}` : 'Invoice'}
      footer={
        <>
          <button className="btn-light" onClick={() => window.print()}>
            Print
          </button>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {!i ? (
        <Skeleton rows={4} />
      ) : (
        <>
          <p className="mb-2 text-sm">
            <b>{i.student_name}</b> <span className="text-muted">{i.admission_no}</span> ·{' '}
            {i.hostel_name || '—'} · Due {day(i.due_date)} ·{' '}
            <Badge tone={tone(i.status)}>{i.status}</Badge>
            {i.overdue && <Badge tone="danger">overdue</Badge>}
          </p>
          <Grid
            label="Invoice lines"
            rows={i.lines}
            columns={[
              { key: 'description', title: 'Description', render: (l: any) => l.description },
              { key: 'amount', title: 'Amount', align: 'right', render: (l: any) => inr(l.amount) },
            ]}
          />
          <p className="mt-2 text-right text-sm">
            Total <b>{inr(i.total)}</b> · Paid {inr(i.paid_amount)} · Balance{' '}
            <b>{inr(i.balance)}</b>
          </p>
          {i.cancel_reason && <p className="text-sm text-danger">Cancelled: {i.cancel_reason}</p>}
          {i.payments.length > 0 && (
            <>
              <h4 className="mt-3 text-sm font-semibold">Payments</h4>
              <Grid
                label="Payments on this invoice"
                rows={i.payments.map((p: any, n: number) => ({ ...p, id: `${p.payment_id}-${n}` }))}
                columns={[
                  { key: 'at', title: 'When', render: (p: any) => day(p.at) },
                  {
                    key: 'receipt_no',
                    title: 'Receipt',
                    render: (p: any) => <span className="font-mono text-xs">{p.receipt_no}</span>,
                  },
                  {
                    key: 'kind',
                    title: 'Type',
                    render: (p: any) => <Badge tone={tone(p.kind)}>{p.kind}</Badge>,
                  },
                  { key: 'mode', title: 'Mode', render: (p: any) => p.mode },
                  {
                    key: 'amount',
                    title: 'Amount',
                    align: 'right',
                    render: (p: any) => `${p.kind === 'refund' ? '− ' : ''}${inr(p.amount)}`,
                  },
                ]}
              />
            </>
          )}
        </>
      )}
    </Modal>
  );
}

export default function Invoices() {
  const { can } = useAuth();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [modal, setModal] = useState<'gen' | 'new' | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [pay, setPay] = useState<any>(null);
  const list = useAppSelector(selectInvoices);
  const load = useCallback(
    () =>
      void dispatch(
        fetchInvoices({ page, limit: pageSize, q: search, status, overdue: overdue ? 'true' : '' }),
      ),
    [dispatch, pageSize, page, search, status, overdue],
  );
  useEffect(load, [load]);
  const refresh = load;
  return (
    <>
      <PageHeader
        title="Fee Invoices"
        trail={['Finance']}
        actions={
          <>
            {can('fee_invoice.add') && (
              <button className="btn-light" onClick={() => setModal('gen')}>
                Generate monthly
              </button>
            )}
            {can('fee_invoice.add') && (
              <button className="btn-primary" onClick={() => setModal('new')}>
                New invoice
              </button>
            )}
          </>
        }
      />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search invoice no. or student…"
            aria-label="Search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {['open', 'partial', 'paid', 'cancelled'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={overdue}
              onChange={(e) => {
                setOverdue(e.target.checked);
                setPage(1);
              }}
            />{' '}
            Overdue only
          </label>
        </div>
        {list.status === 'loading' && !list.data.rows.length ? (
          <Skeleton />
        ) : list.status === 'error' ? (
          <ErrorState error={list.error} retry={load} />
        ) : !list.data.rows.length ? (
          <Empty
            title="No invoices found"
            hint="Use “Generate monthly” to bill a hostel for a month."
          />
        ) : (
          <>
            <Grid
              label="Fee invoices"
              rows={list.data.rows}
              columns={[
                {
                  key: 'invoice_no',
                  title: 'Invoice',
                  render: (r: any) => (
                    <button
                      className="font-mono text-xs text-primary"
                      onClick={() => setView(r.id)}
                    >
                      {r.invoice_no}
                    </button>
                  ),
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
                { key: 'period', title: 'Period', render: (r: any) => r.period || 'Manual' },
                { key: 'due', title: 'Due', render: (r: any) => day(r.due_date) },
                { key: 'total', title: 'Total', align: 'right', render: (r: any) => inr(r.total) },
                {
                  key: 'balance',
                  title: 'Balance',
                  align: 'right',
                  render: (r: any) => inr(r.balance),
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => (
                    <>
                      <Badge tone={tone(r.status)}>{r.status}</Badge>
                      {r.overdue && <Badge tone="danger">overdue</Badge>}
                    </>
                  ),
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  minWidth: 190,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      {['open', 'partial'].includes(r.status) &&
                        can('fee_payment.collect_payment') && (
                          <button className="btn-light btn-sm" onClick={() => setPay(r)}>
                            Collect
                          </button>
                        )}
                      {r.status === 'open' && can('fee_invoice.cancel') && (
                        <NoteAction
                          danger
                          label="Cancel"
                          title="Cancel invoice"
                          path={`/fees/invoices/${r.id}/cancel`}
                          onDone={refresh}
                        />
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
      {modal === 'gen' && <Generate onClose={() => setModal(null)} onDone={refresh} />}
      {modal === 'new' && <Create onClose={() => setModal(null)} onDone={refresh} />}
      {view && <Detail id={view} onClose={() => setView(null)} />}
      {pay && (
        <CollectModal
          student={{
            id: pay.student_id,
            full_name: pay.student_name,
            admission_no: pay.admission_no,
          }}
          invoice={pay}
          onClose={() => setPay(null)}
          onDone={refresh}
        />
      )}
    </>
  );
}
