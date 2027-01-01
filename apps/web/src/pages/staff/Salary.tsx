import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  approveSalary,
  fetchSalary,
  generateSalary,
  paySalary,
  updateSalary,
} from '../../slices/salary/thunk';
import { selectSalary } from '../../slices/salary/reducer';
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
import { NoteAction, inr } from '../finance/shared';
import { Bar, label, prevMonth, statusTone, useHostelPick } from './shared';

const MODES = ['cash', 'upi', 'bank', 'cheque', 'card'];
const STATUSES = ['draft', 'approved', 'paid', 'cancelled', 'reversed'];

export default function Salary() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select } = useHostelPick(true);
  const [period, setPeriod] = useState(prevMonth());
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [edit, setEdit] = useState<any>(null);
  const [pay, setPay] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const q = useAppSelector(selectSalary);
  useEffect(() => setPage(1), [hostelId, period, status, search]);
  const refresh = useCallback(
    () =>
      void dispatch(fetchSalary({ hostelId, period, status, q: search, page, limit: pageSize })),
    [dispatch, hostelId, period, status, search, page, pageSize],
  );
  useEffect(refresh, [refresh]);
  const run = (p: Promise<any>, ok: string, after?: () => void) => {
    setBusy(true);
    p.then(() => {
      toast('success', ok);
      after?.();
      refresh();
    })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  const generate = () =>
    run(
      dispatch(generateSalary({ hostelId, period }))
        .unwrap()
        .then((r: any) => {
          if (!r.created)
            throw { message: 'Every active staff member already has a slip for this month' };
          return r;
        }),
      'Salary slips generated',
    );
  return (
    <>
      <PageHeader
        title="Salary"
        trail={['Staff']}
        actions={
          can('salary.add') ? (
            <button
              className="btn-primary"
              disabled={!hostelId || !period || busy}
              title={hostelId ? undefined : 'Choose a hostel first'}
              onClick={generate}
            >
              {busy ? <Spinner /> : 'Generate slips'}
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>
          {select}
          <input
            className="input w-44"
            type="month"
            aria-label="Month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <input
            className="input max-w-[14rem]"
            placeholder="Search staff…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {q.data.totals && (
            <span className="ml-auto flex gap-2">
              <Badge tone="info">Payable {inr(q.data.totals.payable)}</Badge>
              <Badge tone="success">Paid {inr(q.data.totals.paid)}</Badge>
            </span>
          )}
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty
            title="No salary slips for this selection"
            hint={can('salary.add') ? 'Choose a hostel and generate the month’s slips.' : undefined}
          />
        ) : (
          <Grid
            label="Salary slips"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    {r.status === 'draft' && can('salary.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setEdit({ id: r.id, allowances: r.allowances, deductions: r.deductions })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {r.status === 'draft' && can('salary.approve') && (
                      <button
                        className="btn-light btn-sm text-success"
                        onClick={() => run(dispatch(approveSalary(r.id)).unwrap(), 'Slip approved')}
                      >
                        Approve
                      </button>
                    )}
                    {r.status === 'approved' && can('salary.approve') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setPay({
                            id: r.id,
                            name: r.staff_name,
                            net: r.net_amount,
                            mode: 'bank',
                            reference: '',
                          })
                        }
                      >
                        Pay
                      </button>
                    )}
                    {(r.status === 'draft' || r.status === 'approved') && can('salary.edit') && (
                      <NoteAction
                        danger
                        label="Cancel"
                        title="Cancel salary slip"
                        path={`/staff/salary/${r.id}/cancel`}
                        onDone={refresh}
                      />
                    )}
                    {r.status === 'paid' && (can('salary.delete') || can('salary.approve')) && (
                      <NoteAction
                        danger
                        label="Reverse"
                        title="Reverse paid salary"
                        path={`/staff/salary/${r.id}/reverse`}
                        onDone={refresh}
                      />
                    )}
                  </div>
                ),
              },
              {
                key: 'staff_name',
                title: 'Staff',
                render: (r: any) => (
                  <span>
                    <b>{r.staff_name}</b> <span className="text-muted">{r.employee_code}</span>
                  </span>
                ),
              },
              { key: 'period', title: 'Month', render: (r: any) => r.period },
              {
                key: 'base_salary',
                title: 'Base',
                align: 'right',
                render: (r: any) => inr(r.base_salary),
              },
              {
                key: 'present_days',
                title: 'Paid days',
                align: 'right',
                render: (r: any) => `${r.present_days} / ${r.working_days}`,
              },
              {
                key: 'allowances',
                title: 'Allowances',
                align: 'right',
                render: (r: any) => inr(r.allowances),
              },
              {
                key: 'deductions',
                title: 'Deductions',
                align: 'right',
                render: (r: any) => inr(r.deductions),
              },
              {
                key: 'net_amount',
                title: 'Net pay',
                align: 'right',
                render: (r: any) => <b>{inr(r.net_amount)}</b>,
              },
              {
                key: 'status',
                title: 'Status',
                render: (r: any) => (
                  <span title={r.reason || r.reference || undefined}>
                    <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                  </span>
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
        )}
      </div>
      {edit && (
        <Modal
          open
          onClose={() => setEdit(null)}
          title="Edit draft slip"
          footer={
            <>
              <button className="btn-light" onClick={() => setEdit(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || edit.allowances === '' || edit.deductions === ''}
                onClick={() =>
                  run(
                    dispatch(
                      updateSalary({
                        id: edit.id,
                        body: { allowances: edit.allowances, deductions: edit.deductions },
                      }),
                    ).unwrap(),
                    'Slip updated',
                    () => setEdit(null),
                  )
                }
              >
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <Field label="Allowances (₹)">
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              aria-label="Allowances"
              value={edit.allowances}
              onChange={(e) => setEdit((s: any) => ({ ...s, allowances: e.target.value }))}
            />
          </Field>
          <Field label="Deductions (₹)">
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              aria-label="Deductions"
              value={edit.deductions}
              onChange={(e) => setEdit((s: any) => ({ ...s, deductions: e.target.value }))}
            />
          </Field>
        </Modal>
      )}
      {pay && (
        <Modal
          open
          onClose={() => setPay(null)}
          title={`Pay ${pay.name}`}
          footer={
            <>
              <button className="btn-light" onClick={() => setPay(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() =>
                  run(
                    dispatch(
                      paySalary({
                        id: pay.id,
                        body: {
                          mode: pay.mode,
                          ...(pay.reference.trim() ? { reference: pay.reference.trim() } : {}),
                        },
                      }),
                    ).unwrap(),
                    'Salary paid',
                    () => setPay(null),
                  )
                }
              >
                {busy ? <Spinner /> : `Pay ${inr(pay.net)}`}
              </button>
            </>
          }
        >
          <Field label="Payment mode" required>
            <Select
              className="input"
              aria-label="Payment mode"
              value={pay.mode}
              onChange={(e) => setPay((s: any) => ({ ...s, mode: e.target.value }))}
            >
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {label(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference (UTR / cheque no.)">
            <input
              className="input"
              maxLength={80}
              value={pay.reference}
              onChange={(e) => setPay((s: any) => ({ ...s, reference: e.target.value }))}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
