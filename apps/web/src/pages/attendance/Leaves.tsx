import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { approveLeave, createLeave, fetchLeaves } from '../../slices/leave/thunk';
import { selectLeaves } from '../../slices/leave/reducer';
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
import { NoteAction, StudentPicker, day, tone } from '../finance/shared';

const TYPES = ['home', 'medical', 'emergency', 'other'];
const today = () => new Date().toISOString().slice(0, 10);

function Approve({ id, onDone }: { id: string; onDone: () => void }) {
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(approveLeave(id))
      .unwrap()
      .then(() => {
        toast('success', 'Leave approved');
        onDone();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <button className="btn-primary btn-sm" disabled={busy} onClick={go}>
      {busy ? <Spinner /> : 'Approve'}
    </button>
  );
}

export default function Leaves() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [student, setStudent] = useState<any>(null);
  const [f, setF] = useState({
    leaveType: 'home',
    fromDate: today(),
    toDate: today(),
    destination: '',
    reason: '',
  });
  const list = useAppSelector(selectLeaves);
  const load = useCallback(
    () => void dispatch(fetchLeaves({ page, limit: pageSize, status, q: search })),
    [dispatch, pageSize, page, status, search],
  );
  useEffect(load, [load]);
  const [saving, setSaving] = useState(false);
  const add = () => {
    setSaving(true);
    dispatch(
      createLeave({
        studentId: student.id,
        leaveType: f.leaveType,
        fromDate: f.fromDate,
        toDate: f.toDate,
        reason: f.reason.trim(),
        ...(f.destination.trim() ? { destination: f.destination.trim() } : {}),
      }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Leave request created');
        setAdding(false);
        setStudent(null);
        setF({
          leaveType: 'home',
          fromDate: today(),
          toDate: today(),
          destination: '',
          reason: '',
        });
        load();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <>
      <PageHeader
        title="Leave"
        trail={['Attendance & Leave']}
        actions={
          can('leave.add') ? (
            <button className="btn-primary" onClick={() => setAdding(true)}>
              New leave request
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search student or reason…"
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
            {['pending', 'approved', 'rejected', 'cancelled'].map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </div>
        {list.status === 'loading' && !list.data.rows.length ? (
          <Skeleton />
        ) : list.status === 'error' ? (
          <ErrorState error={list.error} retry={load} />
        ) : !list.data.rows.length ? (
          <Empty title="No leave requests" />
        ) : (
          <>
            <Grid
              label="Leave requests"
              rows={list.data.rows}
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
                { key: 'hostel', title: 'Hostel', render: (r: any) => r.hostel_name || '—' },
                {
                  key: 'leave_type',
                  title: 'Type',
                  render: (r: any) => <span className="capitalize">{r.leave_type}</span>,
                },
                {
                  key: 'dates',
                  title: 'Dates',
                  render: (r: any) => `${day(r.from_date)} → ${day(r.to_date)} (${r.days}d)`,
                },
                { key: 'reason', title: 'Reason', render: (r: any) => r.reason },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => <Badge tone={tone(r.status)}>{r.status}</Badge>,
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      {r.status === 'pending' && can('leave.approve') && (
                        <Approve id={r.id} onDone={load} />
                      )}
                      {r.status === 'pending' && can('leave.reject') && (
                        <NoteAction
                          label="Reject"
                          title="Reject leave"
                          path={`/leaves/${r.id}/reject`}
                          field="note"
                          danger
                          onDone={load}
                        />
                      )}
                      {(r.status === 'pending' ||
                        (r.status === 'approved' && String(r.to_date) >= today())) &&
                        can('leave.cancel') && (
                          <NoteAction
                            label="Cancel"
                            title="Cancel leave"
                            path={`/leaves/${r.id}/cancel`}
                            field="note"
                            required={false}
                            onDone={load}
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
      {adding && (
        <Modal
          open
          onClose={() => setAdding(false)}
          title="New leave request"
          footer={
            <>
              <button className="btn-light" onClick={() => setAdding(false)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={saving || !student || f.reason.trim().length < 3 || f.toDate < f.fromDate}
                onClick={add}
              >
                {saving ? <Spinner /> : 'Create request'}
              </button>
            </>
          }
        >
          <Field label="Student" required>
            <StudentPicker value={student} onChange={setStudent} />
          </Field>
          <div className="grid gap-x-3 sm:grid-cols-3">
            <Field label="Type" required>
              <Select
                className="input"
                aria-label="Leave type"
                value={f.leaveType}
                onChange={set('leaveType')}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From" required>
              <input
                className="input"
                type="date"
                aria-label="From date"
                value={f.fromDate}
                onChange={set('fromDate')}
              />
            </Field>
            <Field label="To" required>
              <input
                className="input"
                type="date"
                aria-label="To date"
                min={f.fromDate}
                value={f.toDate}
                onChange={set('toDate')}
              />
            </Field>
          </div>
          <Field label="Destination">
            <input
              className="input"
              maxLength={200}
              value={f.destination}
              onChange={set('destination')}
            />
          </Field>
          <Field label="Reason" required>
            <input
              className="input"
              maxLength={300}
              aria-label="Reason"
              value={f.reason}
              onChange={set('reason')}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
