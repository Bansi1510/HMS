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
import { NoteAction, StudentPicker, day, tone } from '../finance/shared';

const TYPES = ['home', 'medical', 'emergency', 'other'];
const today = () => new Date().toISOString().slice(0, 10);

function Approve({ id, onDone }: { id: string; onDone: () => void }) {
  const { toast } = useToast();
  const go = useMutation({
    mutationFn: () => api(`/leaves/${id}/approve`, { body: {} }),
    onSuccess: () => {
      toast('success', 'Leave approved');
      onDone();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <button className="btn-primary btn-sm" disabled={go.isPending} onClick={() => go.mutate()}>
      {go.isPending ? <Spinner /> : 'Approve'}
    </button>
  );
}

export default function Leaves() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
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
  const q = useQuery({
    queryKey: ['leaves', page, status, search],
    queryFn: () =>
      api<{ rows: any[]; meta: any }>(`/leaves${qs({ page, limit: 10, status, q: search })}`),
    placeholderData: (x) => x,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['leaves'] });
    void qc.invalidateQueries({ queryKey: ['hostel-dashboard'] });
  };
  const add = useMutation({
    mutationFn: () =>
      api('/leaves', {
        body: {
          studentId: student.id,
          leaveType: f.leaveType,
          fromDate: f.fromDate,
          toDate: f.toDate,
          reason: f.reason.trim(),
          ...(f.destination.trim() ? { destination: f.destination.trim() } : {}),
        },
      }),
    onSuccess: () => {
      toast('success', 'Leave request created');
      setAdding(false);
      setStudent(null);
      setF({ leaveType: 'home', fromDate: today(), toDate: today(), destination: '', reason: '' });
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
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
          <select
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
          </select>
        </div>
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.rows.length ? (
          <Empty title="No leave requests" />
        ) : (
          <>
            <Grid
              label="Leave requests"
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
                        <Approve id={r.id} onDone={refresh} />
                      )}
                      {r.status === 'pending' && can('leave.reject') && (
                        <NoteAction
                          label="Reject"
                          title="Reject leave"
                          path={`/leaves/${r.id}/reject`}
                          field="note"
                          danger
                          onDone={refresh}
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
                            onDone={refresh}
                          />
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
                disabled={
                  add.isPending || !student || f.reason.trim().length < 3 || f.toDate < f.fromDate
                }
                onClick={() => add.mutate()}
              >
                {add.isPending ? <Spinner /> : 'Create request'}
              </button>
            </>
          }
        >
          <Field label="Student" required>
            <StudentPicker value={student} onChange={setStudent} />
          </Field>
          <div className="grid gap-x-3 sm:grid-cols-3">
            <Field label="Type" required>
              <select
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
              </select>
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
