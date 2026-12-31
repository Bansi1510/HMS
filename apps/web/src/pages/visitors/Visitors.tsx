import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createVisitor,
  deleteVisitor,
  fetchVisitors,
  visitorStep,
} from '../../slices/visitor/thunk';
import { selectVisitors } from '../../slices/visitor/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Confirm, Modal } from '../../components/ui/Modal';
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
import { NoteAction, StudentPicker } from '../finance/shared';
import { Bar, useHostelPick } from '../mess/shared';

const STATUSES = ['pending', 'approved', 'rejected', 'checked_in', 'checked_out'];
const TONE: Record<string, any> = {
  pending: 'warning',
  approved: 'info',
  rejected: 'danger',
  checked_in: 'success',
  checked_out: 'muted',
};
const label = (s: string) => s.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
const when = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const ID_TYPES = ['aadhaar', 'passport', 'driving_licence', 'voter_id', 'other'];
const blank = {
  visitorName: '',
  phone: '',
  relation: '',
  purpose: '',
  idProofType: '',
  idProofNo: '',
};

/** One-click POST (approve / check-in / check-out). */
function Step({
  id,
  action,
  text,
  primary,
  onDone,
}: {
  id: string;
  action: string;
  text: string;
  primary?: boolean;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const go = () => {
    setBusy(true);
    dispatch(visitorStep({ id, action }))
      .unwrap()
      .then(() => {
        toast('success', text);
        onDone();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <button
      className={primary ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
      disabled={busy}
      onClick={go}
    >
      {busy ? <Spinner /> : text}
    </button>
  );
}

export default function Visitors() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select } = useHostelPick(true);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [student, setStudent] = useState<any>(null);
  const [f, setF] = useState(blank);
  const [del, setDel] = useState<any>(null);
  const q = useAppSelector(selectVisitors);
  const refresh = useCallback(
    () => void dispatch(fetchVisitors({ hostelId, page, limit: 10, status, q: search })),
    [dispatch, hostelId, page, status, search],
  );
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, [refresh]);
  const [adding2, setAdding2] = useState(false);
  const [removing, setRemoving] = useState(false);
  const add = () => {
    setAdding2(true);
    dispatch(
      createVisitor({
        studentId: student.id,
        visitorName: f.visitorName.trim(),
        ...Object.fromEntries(
          (['phone', 'relation', 'purpose', 'idProofType', 'idProofNo'] as const)
            .filter((k) => f[k].trim())
            .map((k) => [k, f[k].trim()]),
        ),
      }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Visitor registered');
        setAdding(false);
        setStudent(null);
        setF(blank);
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setAdding2(false));
  };
  const remove = (id: string) => {
    setRemoving(true);
    dispatch(deleteVisitor(id))
      .unwrap()
      .then(() => {
        toast('success', 'Entry deleted');
        setDel(null);
        refresh();
      })
      .catch((e) => {
        toast('error', errMsg(e));
        setDel(null);
      })
      .finally(() => setRemoving(false));
  };
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <>
      <PageHeader
        title="Visitors"
        trail={['Security']}
        actions={
          can('visitor.add') ? (
            <button className="btn-primary" onClick={() => setAdding(true)}>
              Register visitor
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>
          {select}
          <input
            className="input max-w-xs"
            placeholder="Search visitor, phone or student…"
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
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
          {q.data.meta && <Badge tone="success">{q.data.meta.inside} inside now</Badge>}
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty title="No visitors" />
        ) : (
          <>
            <Grid
              label="Visitors"
              rows={q.data.rows}
              columns={[
                {
                  key: 'visitor',
                  title: 'Visitor',
                  render: (r: any) => (
                    <span>
                      <b>{r.visitor_name}</b>{' '}
                      <span className="text-muted">
                        {[r.relation, r.phone].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  ),
                },
                {
                  key: 'student',
                  title: 'Meeting',
                  render: (r: any) => (
                    <span>
                      {r.student_name} <span className="text-muted">{r.hostel_name}</span>
                    </span>
                  ),
                },
                { key: 'purpose', title: 'Purpose', render: (r: any) => r.purpose || '—' },
                {
                  key: 'id',
                  title: 'ID',
                  render: (r: any) =>
                    r.id_proof_type ? `${label(r.id_proof_type)} ${r.id_proof_no || ''}` : '—',
                },
                { key: 'in', title: 'In', render: (r: any) => when(r.checked_in_at) },
                { key: 'out', title: 'Out', render: (r: any) => when(r.checked_out_at) },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => <Badge tone={TONE[r.status]}>{label(r.status)}</Badge>,
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      {r.status === 'pending' && can('visitor.approve') && (
                        <Step id={r.id} action="approve" text="Approve" primary onDone={refresh} />
                      )}
                      {r.status === 'pending' && can('visitor.reject') && (
                        <NoteAction
                          label="Reject"
                          title="Reject visitor"
                          path={`/visitors/${r.id}/reject`}
                          field="note"
                          danger
                          onDone={refresh}
                        />
                      )}
                      {r.status === 'approved' && can('visitor.edit') && (
                        <Step
                          id={r.id}
                          action="check-in"
                          text="Check in"
                          primary
                          onDone={refresh}
                        />
                      )}
                      {r.status === 'checked_in' && can('visitor.edit') && (
                        <Step
                          id={r.id}
                          action="check-out"
                          text="Check out"
                          primary
                          onDone={refresh}
                        />
                      )}
                      {(r.status === 'pending' || r.status === 'rejected') &&
                        can('visitor.delete') && (
                          <button
                            className="btn-light btn-sm text-danger"
                            onClick={() => setDel(r)}
                          >
                            Delete
                          </button>
                        )}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination
              page={q.data.meta!.page}
              limit={q.data.meta!.limit}
              total={q.data.meta!.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {adding && (
        <Modal
          open
          onClose={() => setAdding(false)}
          title="Register visitor"
          footer={
            <>
              <button className="btn-light" onClick={() => setAdding(false)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={adding2 || !student || f.visitorName.trim().length < 2}
                onClick={add}
              >
                {adding2 ? <Spinner /> : 'Register'}
              </button>
            </>
          }
        >
          <Field label="Student being visited" required>
            <StudentPicker value={student} onChange={setStudent} />
          </Field>
          <Field label="Visitor name" required>
            <input
              className="input"
              maxLength={120}
              aria-label="Visitor name"
              value={f.visitorName}
              onChange={set('visitorName')}
            />
          </Field>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Phone">
              <input className="input" maxLength={20} value={f.phone} onChange={set('phone')} />
            </Field>
            <Field label="Relation">
              <input
                className="input"
                maxLength={40}
                value={f.relation}
                onChange={set('relation')}
              />
            </Field>
            <Field label="ID proof">
              <select
                className="input"
                aria-label="ID proof type"
                value={f.idProofType}
                onChange={set('idProofType')}
              >
                <option value="">None</option>
                {ID_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {label(t)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="ID number">
              <input
                className="input"
                maxLength={40}
                value={f.idProofNo}
                onChange={set('idProofNo')}
              />
            </Field>
          </div>
          <Field label="Purpose">
            <input className="input" maxLength={200} value={f.purpose} onChange={set('purpose')} />
          </Field>
        </Modal>
      )}
      <Confirm
        open={!!del}
        danger
        title="Delete visitor entry"
        message={`Delete the entry for ${del?.visitor_name}?`}
        confirmText="Delete"
        busy={removing}
        onConfirm={() => remove(del.id)}
        onClose={() => setDel(null)}
      />
    </>
  );
}
