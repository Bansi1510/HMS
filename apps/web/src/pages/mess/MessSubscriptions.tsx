import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchMessPlanOptions } from '../../slices/messPlan/thunk';
import { selectMessPlanOptions } from '../../slices/messPlan/reducer';
import {
  createMessSubscription,
  fetchMessSubscriptions,
  setMessSubscriptionStatus,
} from '../../slices/messSubscription/thunk';
import { selectMessSubscriptions } from '../../slices/messSubscription/reducer';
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
import { StudentPicker, day, inr } from '../finance/shared';
import { Bar, today } from './shared';

const TONE: Record<string, any> = { active: 'success', paused: 'warning', ended: 'muted' };

function AddSub({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [student, setStudent] = useState<any>(null);
  const [planId, setPlanId] = useState('');
  const [from, setFrom] = useState(today());
  const dispatch = useAppDispatch();
  const plans = useAppSelector(selectMessPlanOptions);
  const hostelOfStudent = student?.hostel_id;
  useEffect(() => {
    if (hostelOfStudent)
      void dispatch(
        fetchMessPlanOptions({ hostelId: hostelOfStudent, active: 'true', limit: 100 }),
      );
  }, [dispatch, hostelOfStudent]);
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(createMessSubscription({ studentId: student.id, planId, fromDate: from }))
      .unwrap()
      .then(() => {
        toast('success', 'Student added to the mess');
        onDone();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Add student to mess"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button className="btn-primary" disabled={busy || !student || !planId} onClick={go}>
            {busy ? <Spinner /> : 'Add'}
          </button>
        </>
      }
    >
      <Field label="Student" required>
        <StudentPicker
          value={student}
          onChange={(s) => {
            setStudent(s);
            setPlanId('');
          }}
        />
      </Field>
      <Field label="Plan" required>
        <Select
          className="input"
          aria-label="Plan"
          value={planId}
          disabled={!student}
          onChange={(e) => setPlanId(e.target.value)}
        >
          <option value="">{student ? 'Select…' : 'Choose a student first'}</option>
          {(hostelOfStudent ? plans.data.rows : []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {inr(p.monthly_price)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Starts on" required>
        <input
          className="input"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </Field>
    </Modal>
  );
}

export default function MessSubscriptions() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const q = useAppSelector(selectMessSubscriptions);
  const refresh = useCallback(
    () => void dispatch(fetchMessSubscriptions({ page, limit: pageSize, status, q: search })),
    [dispatch, pageSize, page, status, search],
  );
  useEffect(refresh, [refresh]);
  const [moving, setMoving] = useState(false);
  const move = (a: { id: string; status: string }) => {
    setMoving(true);
    dispatch(setMessSubscriptionStatus(a))
      .unwrap()
      .then(() => {
        toast('success', 'Subscription updated');
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setMoving(false));
  };
  return (
    <>
      <PageHeader
        title="Mess subscriptions"
        trail={['Mess']}
        actions={
          can('mess_subscription.add') ? (
            <button className="btn-primary" onClick={() => setAdding(true)}>
              Add student
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>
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
            {['active', 'paused', 'ended'].map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty title="No mess subscriptions" />
        ) : (
          <>
            <Grid
              label="Mess subscriptions"
              rows={q.data.rows}
              columns={[
                {
                  key: 'student',
                  title: 'Student',
                  render: (r: any) => (
                    <span>
                      <b>{r.student_name}</b> <span className="text-muted">{r.admission_no}</span>
                    </span>
                  ),
                },
                { key: 'hostel', title: 'Hostel', render: (r: any) => r.hostel_name },
                { key: 'plan', title: 'Plan', render: (r: any) => r.plan_name },
                {
                  key: 'price',
                  title: 'Per month',
                  align: 'right',
                  render: (r: any) => inr(r.monthly_price),
                },
                {
                  key: 'dates',
                  title: 'Period',
                  render: (r: any) =>
                    `${day(r.from_date)} → ${r.to_date ? day(r.to_date) : 'ongoing'}`,
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => <Badge tone={TONE[r.status]}>{r.status}</Badge>,
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) =>
                    r.status !== 'ended' &&
                    can('mess_subscription.edit') && (
                      <div className="flex justify-end gap-1">
                        <button
                          className="btn-light btn-sm"
                          disabled={moving}
                          onClick={() =>
                            move({
                              id: r.id,
                              status: r.status === 'active' ? 'paused' : 'active',
                            })
                          }
                        >
                          {r.status === 'active' ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          className="btn-light btn-sm text-danger"
                          disabled={moving}
                          onClick={() => move({ id: r.id, status: 'ended' })}
                        >
                          End
                        </button>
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
      {adding && (
        <AddSub
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
    </>
  );
}
