import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import {
  collectDeposit,
  fetchDeposit,
  fetchDeposits,
  forfeitDeposit,
  refundDeposit,
} from '../../slices/deposit/thunk';
import { selectDeposit, selectDeposits } from '../../slices/deposit/reducer';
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
import { StudentPicker, inr } from './Allocations';

const MODES = ['cash', 'upi', 'bank', 'cheque', 'card'];
const when = (d: string) =>
  new Date(d).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
type Act = { kind: 'collect' | 'refund' | 'forfeit'; dep?: any } | null;

function Entry({ act, onClose }: { act: NonNullable<Act>; onClose: () => void }) {
  const { toast } = useToast();
  const [student, setStudent] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [ref, setRef] = useState('');
  const [reason, setReason] = useState('');
  const dispatch = useAppDispatch();
  const go = useAction(
    (): Promise<any> =>
      act.kind === 'collect'
        ? dispatch(
            collectDeposit({
              studentId: student.id,
              amount: Number(amount),
              mode,
              ...(ref ? { reference: ref } : {}),
            }),
          ).unwrap()
        : act.kind === 'refund'
          ? dispatch(
              refundDeposit({
                id: act.dep.id,
                body: { amount: Number(amount), mode, ...(ref ? { reference: ref } : {}) },
              }),
            ).unwrap()
          : dispatch(
              forfeitDeposit({ id: act.dep.id, body: { amount: Number(amount), reason } }),
            ).unwrap(),
    {
      onSuccess: (r: any) => {
        toast('success', `Recorded — receipt ${r.receiptNo}`);
        onClose();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  const title = {
    collect: 'Collect deposit',
    refund: 'Refund deposit',
    forfeit: 'Forfeit (adjust against damages)',
  }[act.kind];
  const bad =
    !(Number(amount) > 0) ||
    (act.kind === 'collect' && !student) ||
    (act.kind === 'forfeit' && reason.trim().length < 5);
  return (
    <Modal
      open
      onClose={onClose}
      title={title + (act.dep ? ` — ${act.dep.student_name}` : '')}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            disabled={go.isPending || bad}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : 'Record'}
          </button>
        </>
      }
    >
      {act.kind === 'collect' && (
        <Field label="Student" required>
          <StudentPicker value={student} onChange={setStudent} />
        </Field>
      )}
      {act.dep && (
        <p className="mb-2 text-sm text-muted">
          Balance held: <b className="text-ink">{inr(act.dep.balance)}</b>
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
      {act.kind === 'forfeit' ? (
        <Field label="Reason" required>
          <input
            className="input"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      ) : (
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
              value={ref}
              maxLength={100}
              onChange={(e) => setRef(e.target.value)}
            />
          </Field>
        </div>
      )}
      <p className="text-xs text-muted">
        Entries are permanent: a mistake is corrected with a new entry, never an edit.
      </p>
    </Modal>
  );
}
function Ledger({ id, onClose }: { id: string; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const dq = useAppSelector(selectDeposit);
  useEffect(() => {
    void dispatch(fetchDeposit(id));
  }, [dispatch, id]);
  const q = { data: dq.data };
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={q.data ? `Deposit ledger — ${q.data.student_name}` : 'Deposit ledger'}
      footer={
        <button className="btn-light" onClick={onClose}>
          Close
        </button>
      }
    >
      {!q.data ? (
        <Skeleton rows={4} />
      ) : (
        <>
          <p className="mb-2 text-sm">
            Balance: <b>{inr(q.data.balance)}</b> · Collected: {inr(q.data.collected)}
          </p>
          <Grid
            label="Deposit ledger"
            rows={q.data.entries}
            columns={[
              { key: 'created_at', title: 'When', render: (e: any) => when(e.created_at) },
              {
                key: 'receipt_no',
                title: 'Receipt',
                render: (e: any) => <span className="font-mono text-xs">{e.receipt_no}</span>,
              },
              {
                key: 'kind',
                title: 'Type',
                render: (e: any) => (
                  <Badge
                    tone={
                      e.kind === 'collect' ? 'success' : e.kind === 'refund' ? 'info' : 'warning'
                    }
                  >
                    {e.kind}
                  </Badge>
                ),
              },
              {
                key: 'mode',
                title: 'Mode',
                render: (e: any) => `${e.mode ?? ''}${e.reference ? ` · ${e.reference}` : ''}`,
              },
              {
                key: 'amount',
                title: 'Amount',
                align: 'right',
                dataType: 'number',
                render: (e: any) => `${e.kind === 'collect' ? '' : '− '}${inr(e.amount)}`,
              },
              { key: 'note', title: 'Note' },
            ]}
          />
        </>
      )}
    </Modal>
  );
}
export default function Deposits() {
  const { can } = useAuth();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [held, setHeld] = useState(true);
  const [act, setAct] = useState<Act>(null);
  const [view, setView] = useState<string | null>(null);
  const q = useAppSelector(selectDeposits);
  const load = useCallback(
    () =>
      void dispatch(fetchDeposits({ page, limit: pageSize, q: search, held: held ? 'true' : '' })),
    [dispatch, pageSize, page, search, held],
  );
  useEffect(() => load(), [load]);
  const done = load;
  return (
    <>
      <PageHeader
        title="Security Deposits"
        trail={['Allocation']}
        actions={
          can('deposit.add') && (
            <button className="btn-primary" onClick={() => setAct({ kind: 'collect' })}>
              Collect deposit
            </button>
          )
        }
      />
      <div className="card">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search student…"
            aria-label="Search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={held}
              onChange={(e) => {
                setHeld(e.target.checked);
                setPage(1);
              }}
            />
            Only with a balance
          </label>
        </div>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.meta) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={load} />
        ) : !q.data.rows.length ? (
          <Empty title="No deposits" />
        ) : (
          <>
            <Grid
              label="Security deposits"
              rows={q.data.rows}
              columns={[
                {
                  key: 'student_name',
                  title: 'Student',
                  minWidth: 170,
                  render: (d: any) => (
                    <>
                      <b className="text-heading">{d.student_name}</b>
                      <div className="text-xs text-muted">{d.admission_no}</div>
                    </>
                  ),
                },
                {
                  key: 'collected',
                  title: 'Collected',
                  align: 'right',
                  dataType: 'number',
                  render: (d: any) => inr(d.collected),
                },
                {
                  key: 'balance',
                  title: 'Balance held',
                  align: 'right',
                  dataType: 'number',
                  render: (d: any) => <span className="font-medium">{inr(d.balance)}</span>,
                },
                {
                  key: '_actions',
                  title: 'Actions',
                  align: 'right',
                  sortable: false,
                  fixed: 'right',
                  minWidth: 240,
                  render: (d: any) => (
                    <div className="flex justify-end gap-1">
                      <button className="btn-light btn-sm" onClick={() => setView(d.id)}>
                        Ledger
                      </button>
                      {can('deposit.add') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setAct({ kind: 'collect', dep: d })}
                        >
                          Add
                        </button>
                      )}
                      {can('deposit.refund_payment') && Number(d.balance) > 0 && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setAct({ kind: 'refund', dep: d })}
                        >
                          Refund
                        </button>
                      )}
                      {can('deposit.edit') && Number(d.balance) > 0 && (
                        <button
                          className="btn-light btn-sm text-danger"
                          onClick={() => setAct({ kind: 'forfeit', dep: d })}
                        >
                          Forfeit
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
              paging={{
                onLimit: setPageSize,
                page: q.data.meta!.page,
                limit: q.data.meta!.limit,
                total: q.data.meta!.total,
                onPage: setPage,
              }}
            />
          </>
        )}
      </div>
      {act && (
        <Entry
          act={act.kind === 'collect' && act.dep ? { ...act, kind: 'collect' } : act}
          onClose={() => {
            setAct(null);
            done();
          }}
        />
      )}
      {view && <Ledger id={view} onClose={() => setView(null)} />}
    </>
  );
}
