import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Kpi } from '../../components/ui/Charts';
import { Icon } from '../../components/ui/Icon';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  assignComplaint,
  commentComplaint,
  createComplaint,
  deleteComplaint,
  fetchComplaint,
  fetchComplaintRefs,
  fetchComplaints,
  fetchComplaintSummary,
  setComplaintStatus,
} from '../../slices/complaint/thunk';
import {
  clearComplaint,
  selectComplaint,
  selectComplaintRefs,
  selectComplaints,
  selectComplaintSummary,
} from '../../slices/complaint/reducer';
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
import { NoteAction } from '../finance/shared';
import { StudentPicker } from '../allocation/Allocations';
import {
  Bar,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  PRIORITIES,
  cap,
  label,
  tone,
  useHostelPick,
  when,
} from './shared';

const blank = {
  hostelId: '',
  title: '',
  category: 'other',
  priority: 'medium',
  description: '',
  roomId: '',
};

export default function Complaints() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [form, setForm] = useState<any>(null);
  const [student, setStudent] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [del, setDel] = useState<any>(null);
  const q = useAppSelector(selectComplaints);
  const sum = useAppSelector(selectComplaintSummary);
  const refs = useAppSelector(selectComplaintRefs);
  useEffect(() => setPage(1), [hostelId, status, priority, category, search]);
  const refresh = useCallback(() => {
    void dispatch(
      fetchComplaints({ hostelId, status, priority, category, q: search, page, limit: pageSize }),
    );
    void dispatch(fetchComplaintSummary({ hostelId }));
  }, [dispatch, hostelId, status, priority, category, search, page, pageSize]);
  useEffect(refresh, [refresh]);
  const formHostel = form?.hostelId;
  useEffect(() => {
    if (formHostel) void dispatch(fetchComplaintRefs(formHostel));
  }, [dispatch, formHostel]);
  const set = (k: string, v: any) => setForm((s: any) => ({ ...s, [k]: v }));
  const save = () => {
    setSaving(true);
    dispatch(
      createComplaint({
        hostelId: form.hostelId,
        title: form.title.trim(),
        category: form.category,
        priority: form.priority,
        description: form.description.trim() || null,
        roomId: form.roomId || null,
        studentId: student?.id || null,
      }),
    )
      .unwrap()
      .then((r: any) => {
        toast('success', `Complaint ${r.ticket_no} raised`);
        setForm(null);
        setStudent(null);
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  const by = sum.data?.by_status || {};
  const hot = (sum.data?.open_by_priority?.urgent || 0) + (sum.data?.open_by_priority?.high || 0);
  return (
    <>
      <PageHeader
        title="Complaints"
        trail={['Maintenance']}
        actions={
          can('complaint.add') ? (
            <button
              className="btn-primary"
              onClick={() => {
                setStudent(null);
                setForm({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' });
              }}
            >
              Raise complaint
            </button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Open"
          value={by.open || 0}
          sub="Waiting to be picked up"
          tone="bg-warning/15 text-warning"
          icon={<Icon name="alert" size={22} />}
        />
        <Kpi
          label="In progress"
          value={by.in_progress || 0}
          sub="Being worked on"
          tone="bg-info/10 text-info"
          icon={<Icon name="wrench" size={22} />}
        />
        <Kpi
          label="Resolved"
          value={by.resolved || 0}
          sub="Waiting to be closed"
          tone="bg-success/10 text-success"
          icon={<Icon name="check" size={22} />}
        />
        <Kpi
          label="Urgent / high"
          value={hot}
          sub="Still open"
          tone="bg-danger/10 text-danger"
          icon={<Icon name="bell" size={22} />}
        />
      </div>
      <div className="card">
        <Bar>
          {select}
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {COMPLAINT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <Select
            className="input max-w-[11rem]"
            aria-label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="">All priorities</option>
            {PRIORITIES.map((s) => (
              <option key={s} value={s}>
                {cap(s)}
              </option>
            ))}
          </Select>
          <Select
            className="input max-w-[11rem]"
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {COMPLAINT_CATEGORIES.map((s) => (
              <option key={s} value={s}>
                {cap(s)}
              </option>
            ))}
          </Select>
          <input
            className="input max-w-[14rem]"
            placeholder="Search ticket, title, student…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty
            title="No complaints"
            hint={can('complaint.add') ? 'Raise a complaint to start a ticket.' : undefined}
          />
        ) : (
          <Grid
            label="Complaints"
            rows={q.data.rows}
            onRowClick={(r: any) => setOpenId(r.id)}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    <button className="btn-light btn-sm" onClick={() => setOpenId(r.id)}>
                      View
                    </button>
                    {['open', 'in_progress'].includes(r.status) && can('complaint.cancel') && (
                      <NoteAction
                        danger
                        label="Cancel"
                        title="Cancel complaint"
                        path={`/complaints/${r.id}/cancel`}
                        onDone={refresh}
                      />
                    )}
                    {['open', 'cancelled'].includes(r.status) && can('complaint.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              {
                key: 'ticket_no',
                title: 'Ticket',
                render: (r: any) => <span className="font-mono text-xs">{r.ticket_no}</span>,
              },
              {
                key: 'title',
                title: 'Complaint',
                minWidth: 220,
                render: (r: any) => (
                  <span>
                    <b>{r.title}</b>
                    {r.student_name && (
                      <span className="block text-xs text-muted">
                        {r.student_name}
                        {r.room_no ? ` · Room ${r.room_no}` : ''}
                      </span>
                    )}
                  </span>
                ),
              },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              { key: 'category', title: 'Category', render: (r: any) => cap(r.category) },
              {
                key: 'priority',
                title: 'Priority',
                render: (r: any) => <Badge tone={tone(r.priority)}>{r.priority}</Badge>,
              },
              {
                key: 'status',
                title: 'Status',
                render: (r: any) => <Badge tone={tone(r.status)}>{label(r.status)}</Badge>,
              },
              {
                key: 'assigned_to_name',
                title: 'Assigned to',
                render: (r: any) => r.assigned_to_name || <span className="text-muted">—</span>,
              },
              {
                key: 'created_at',
                title: 'Raised',
                render: (r: any) => when(r.created_at),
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

      {form && (
        <Modal
          open
          title="Raise complaint"
          onClose={() => setForm(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={saving || !form.hostelId || form.title.trim().length < 3}
                onClick={save}
              >
                {saving ? <Spinner /> : 'Raise complaint'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Complaint hostel"
                value={form.hostelId}
                onChange={(e) => {
                  set('hostelId', e.target.value);
                  set('roomId', '');
                  setStudent(null);
                }}
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Room">
              <Select
                className="input"
                aria-label="Room"
                value={form.roomId}
                onChange={(e) => set('roomId', e.target.value)}
              >
                <option value="">Not room specific</option>
                {refs.hostelId === form.hostelId &&
                  refs.rooms.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_no}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Category" required>
              <Select
                className="input"
                aria-label="Complaint category"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                {COMPLAINT_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" required>
              <Select
                className="input"
                aria-label="Complaint priority"
                value={form.priority}
                onChange={(e) => set('priority', e.target.value)}
              >
                {PRIORITIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Title" required>
            <input
              className="input"
              maxLength={160}
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
            />
          </Field>
          <Field label="Details">
            <textarea
              className="input min-h-[5rem]"
              maxLength={2000}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Field>
          <Field label="Raised by student (optional)">
            <StudentPicker value={student} onChange={setStudent} />
          </Field>
        </Modal>
      )}
      {openId && (
        <ComplaintDetail
          id={openId}
          hostelOk
          onClose={() => {
            setOpenId(null);
            dispatch(clearComplaint());
          }}
          onChanged={refresh}
        />
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.ticket_no ?? '') } : null}
        entity="complaint"
        singular="complaint"
        onDelete={(id) => dispatch(deleteComplaint(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Complaint deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}

const NEXT: Record<
  string,
  { status: string; text: string; note?: 'required' | 'optional'; tone?: string }[]
> = {
  open: [{ status: 'in_progress', text: 'Start work', note: 'optional' }],
  in_progress: [{ status: 'resolved', text: 'Mark resolved', note: 'required' }],
  resolved: [
    { status: 'closed', text: 'Close ticket', note: 'optional' },
    { status: 'in_progress', text: 'Reopen', note: 'required' },
  ],
};

function ComplaintDetail({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  hostelOk?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const d = useAppSelector(selectComplaint);
  const refs = useAppSelector(selectComplaintRefs);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = d.data;
  useEffect(() => {
    void dispatch(fetchComplaint(id));
  }, [dispatch, id]);
  const hostel = c?.hostel_id;
  useEffect(() => {
    if (hostel && refs.hostelId !== hostel) void dispatch(fetchComplaintRefs(hostel));
  }, [dispatch, hostel, refs.hostelId]);
  const reload = () => {
    void dispatch(fetchComplaint(id));
    onChanged();
  };
  const run = (p: Promise<any>, ok: string, after?: () => void) => {
    setBusy(true);
    p.then(() => {
      toast('success', ok);
      after?.();
      reload();
    })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  const edit = c && can('complaint.edit');
  const moves = c ? NEXT[c.status] || [] : [];
  return (
    <Modal open wide title={c ? `${c.ticket_no} · ${c.title}` : 'Complaint'} onClose={onClose}>
      {!c ? (
        d.status === 'error' ? (
          <ErrorState error={d.error} retry={reload} />
        ) : (
          <Skeleton />
        )
      ) : (
        <div className="grid gap-5 md:grid-cols-5">
          <div className="space-y-3 md:col-span-2">
            <div className="flex flex-wrap gap-1">
              <Badge tone={tone(c.status)}>{label(c.status)}</Badge>
              <Badge tone={tone(c.priority)}>{c.priority}</Badge>
              <Badge tone="primary">{cap(c.category)}</Badge>
            </div>
            <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted">Hostel</dt>
              <dd>{c.hostel_name}</dd>
              <dt className="text-muted">Room</dt>
              <dd>{c.room_no ? `Room ${c.room_no}` : '—'}</dd>
              <dt className="text-muted">Student</dt>
              <dd>{c.student_name ? `${c.student_name} (${c.admission_no || ''})` : '—'}</dd>
              <dt className="text-muted">Raised</dt>
              <dd>{when(c.created_at)}</dd>
              {c.resolved_at && (
                <>
                  <dt className="text-muted">Resolved</dt>
                  <dd>{when(c.resolved_at)}</dd>
                </>
              )}
              {c.cancel_reason && (
                <>
                  <dt className="text-muted">Cancelled</dt>
                  <dd>{c.cancel_reason}</dd>
                </>
              )}
            </dl>
            {c.description && <p className="rounded bg-page p-3 text-sm">{c.description}</p>}
            {c.resolution_note && (
              <p className="rounded bg-success/10 p-3 text-sm">
                <b>Resolution:</b> {c.resolution_note}
              </p>
            )}
            {c.maintenance?.length > 0 && (
              <div className="text-sm">
                <p className="mb-1 text-muted">Maintenance work orders</p>
                {c.maintenance.map((m: any) => (
                  <p key={m.id}>
                    <span className="font-mono text-xs">{m.request_no}</span> {m.title}{' '}
                    <Badge tone={tone(m.status)}>{label(m.status)}</Badge>
                  </p>
                ))}
              </div>
            )}
            {edit && ['open', 'in_progress'].includes(c.status) && (
              <Field label="Assigned to">
                <Select
                  className="input"
                  aria-label="Assign to"
                  value={c.assigned_to_staff_id || ''}
                  onChange={(e) =>
                    run(
                      dispatch(assignComplaint({ id, staffId: e.target.value || null })).unwrap(),
                      'Assignment saved',
                    )
                  }
                >
                  <option value="">Unassigned</option>
                  {c.assigned_to_staff_id &&
                    !(
                      refs.hostelId === c.hostel_id &&
                      refs.staff.some((s: any) => s.id === c.assigned_to_staff_id)
                    ) && <option value={c.assigned_to_staff_id}>{c.assigned_to_name}</option>}
                  {refs.hostelId === c.hostel_id &&
                    refs.staff.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({cap(s.designation)})
                      </option>
                    ))}
                </Select>
              </Field>
            )}
            {!edit || !c.assigned_to_name
              ? null
              : !['open', 'in_progress'].includes(c.status) && (
                  <p className="text-sm">
                    <span className="text-muted">Assigned to </span>
                    {c.assigned_to_name}
                  </p>
                )}
            {edit && moves.length > 0 && (
              <div className="rounded border border-line p-3">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                  Move ticket
                </p>
                {pending && (
                  <input
                    className="input mb-2"
                    placeholder={
                      moves.find((m) => m.status === pending && m.note === 'required')
                        ? 'Note (required)'
                        : 'Note (optional)'
                    }
                    value={note}
                    maxLength={1000}
                    onChange={(e) => setNote(e.target.value)}
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {moves.map((m) => (
                    <button
                      key={m.status + m.text}
                      className={
                        pending === m.status + m.text ? 'btn-primary btn-sm' : 'btn-light btn-sm'
                      }
                      disabled={busy}
                      onClick={() => {
                        if (!m.note) return;
                        if (pending === m.status + m.text) {
                          run(
                            dispatch(
                              setComplaintStatus({ id, status: m.status, note: note.trim() }),
                            ).unwrap(),
                            'Ticket updated',
                            () => {
                              setPending(null);
                              setNote('');
                            },
                          );
                        } else setPending(m.status + m.text);
                      }}
                    >
                      {pending === m.status + m.text ? `Confirm: ${m.text}` : m.text}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="md:col-span-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Timeline</p>
            <ol className="max-h-80 space-y-3 overflow-y-auto border-l border-line pl-4">
              {c.comments.map((m: any) => (
                <li key={m.id} className="relative">
                  <span
                    className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ${m.kind === 'system' ? 'bg-muted' : 'bg-primary'}`}
                  />
                  <p className="text-xs text-muted">
                    {m.author_name || 'System'} · {when(m.created_at)}
                    {m.is_internal && <Badge tone="warning">internal</Badge>}
                  </p>
                  <p className={`text-sm ${m.kind === 'system' ? 'text-muted' : ''}`}>{m.body}</p>
                </li>
              ))}
            </ol>
            {edit && !['closed', 'cancelled'].includes(c.status) && (
              <div className="mt-3">
                <textarea
                  className="input min-h-[4rem]"
                  placeholder="Write a comment…"
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
                <div className="mt-2 flex items-center justify-between">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={internal}
                      onChange={(e) => setInternal(e.target.checked)}
                    />
                    Internal note (hidden from view-only staff)
                  </label>
                  <button
                    className="btn-primary btn-sm"
                    disabled={busy || comment.trim().length < 3}
                    onClick={() =>
                      run(
                        dispatch(
                          commentComplaint({ id, body: comment.trim(), isInternal: internal }),
                        ).unwrap(),
                        'Comment added',
                        () => {
                          setComment('');
                          setInternal(false);
                        },
                      )
                    }
                  >
                    {busy ? <Spinner /> : 'Add comment'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
