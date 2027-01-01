import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Kpi } from '../../components/ui/Charts';
import { Icon } from '../../components/ui/Icon';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  approveMaintenance,
  completeMaintenance,
  createMaintenance,
  deleteMaintenance,
  fetchMaintenance,
  fetchMaintenanceRefs,
  fetchMaintenanceSummary,
  startMaintenance,
  updateMaintenance,
} from '../../slices/maintenance/thunk';
import {
  selectMaintenance,
  selectMaintenanceRefs,
  selectMaintenanceSummary,
} from '../../slices/maintenance/reducer';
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
import {
  Bar,
  MAINT_CATEGORIES,
  MAINT_STATUSES,
  PRIORITIES,
  cap,
  label,
  tone,
  useHostelPick,
  when,
} from '../complaints/shared';

const blank = {
  id: '',
  hostelId: '',
  title: '',
  category: 'other',
  priority: 'medium',
  description: '',
  roomId: '',
  complaintId: '',
  estimatedCost: '',
  vendorName: '',
  scheduledOn: '',
  assignedToStaffId: '',
};

export default function Maintenance() {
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
  const [approve, setApprove] = useState<any>(null);
  const [done, setDone] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const q = useAppSelector(selectMaintenance);
  const sum = useAppSelector(selectMaintenanceSummary);
  const refs = useAppSelector(selectMaintenanceRefs);
  useEffect(() => setPage(1), [hostelId, status, priority, category, search]);
  const refresh = useCallback(() => {
    void dispatch(
      fetchMaintenance({ hostelId, status, priority, category, q: search, page, limit: pageSize }),
    );
    void dispatch(fetchMaintenanceSummary({ hostelId }));
  }, [dispatch, hostelId, status, priority, category, search, page, pageSize]);
  useEffect(refresh, [refresh]);
  const refHostel = form?.hostelId || approve?.hostelId;
  useEffect(() => {
    if (refHostel) void dispatch(fetchMaintenanceRefs(refHostel));
  }, [dispatch, refHostel]);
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
  const set = (k: string, v: any) => setForm((s: any) => ({ ...s, [k]: v }));
  const save = () => {
    const body: Record<string, unknown> = {
      title: form.title.trim(),
      category: form.category,
      priority: form.priority,
      description: form.description.trim() || null,
      roomId: form.roomId || null,
      estimatedCost: form.estimatedCost || '0',
      vendorName: form.vendorName.trim() || null,
      scheduledOn: form.scheduledOn || null,
      assignedToStaffId: form.assignedToStaffId || null,
    };
    run(
      dispatch(
        form.id
          ? updateMaintenance({ id: form.id, body })
          : createMaintenance({
              ...body,
              hostelId: form.hostelId,
              complaintId: form.complaintId || null,
            }),
      ).unwrap(),
      'Work order saved',
      () => setForm(null),
    );
  };
  const by = sum.data?.by_status || {};
  const staffOpts = (h: string) =>
    refs.hostelId === h
      ? refs.staff.map((s: any) => (
          <option key={s.id} value={s.id}>
            {s.full_name} ({cap(s.designation)})
          </option>
        ))
      : null;
  return (
    <>
      <PageHeader
        title="Maintenance"
        trail={['Maintenance']}
        actions={
          can('maintenance_request.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setForm({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              New work order
            </button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Awaiting approval"
          value={by.requested || 0}
          sub="Requested"
          tone="bg-warning/15 text-warning"
          icon={<Icon name="alert" size={22} />}
        />
        <Kpi
          label="Approved"
          value={by.approved || 0}
          sub="Ready to start"
          tone="bg-info/10 text-info"
          icon={<Icon name="check" size={22} />}
        />
        <Kpi
          label="In progress"
          value={by.in_progress || 0}
          sub="Work under way"
          tone="bg-primary/10 text-primary"
          icon={<Icon name="wrench" size={22} />}
        />
        <Kpi
          label="Spent on completed"
          value={inr(sum.data?.completed_actual || '0')}
          sub={`Estimated ${inr(sum.data?.completed_estimated || '0')}`}
          tone="bg-success/10 text-success"
          icon={<Icon name="wallet" size={22} />}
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
            {MAINT_STATUSES.map((s) => (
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
            {MAINT_CATEGORIES.map((s) => (
              <option key={s} value={s}>
                {cap(s)}
              </option>
            ))}
          </Select>
          <input
            className="input max-w-[14rem]"
            placeholder="Search request, title, vendor…"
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
            title="No work orders"
            hint={can('maintenance_request.add') ? 'Create a work order for a repair.' : undefined}
          />
        ) : (
          <Grid
            label="Maintenance"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    {r.status === 'requested' && can('maintenance_request.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setForm({
                            ...blank,
                            id: r.id,
                            hostelId: r.hostel_id,
                            title: r.title,
                            category: r.category,
                            priority: r.priority,
                            description: r.description || '',
                            roomId: r.room_id || '',
                            complaintId: r.complaint_id || '',
                            estimatedCost: r.estimated_cost,
                            vendorName: r.vendor_name || '',
                            scheduledOn: r.scheduled_on || '',
                            assignedToStaffId: r.assigned_to_staff_id || '',
                          })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {r.status === 'requested' && can('maintenance_request.approve') && (
                      <button
                        className="btn-light btn-sm text-success"
                        onClick={() =>
                          setApprove({
                            id: r.id,
                            hostelId: r.hostel_id,
                            title: r.title,
                            scheduledOn: r.scheduled_on || '',
                            assignedToStaffId: r.assigned_to_staff_id || '',
                          })
                        }
                      >
                        Approve
                      </button>
                    )}
                    {r.status === 'requested' && can('maintenance_request.approve') && (
                      <NoteAction
                        danger
                        label="Reject"
                        title="Reject work order"
                        path={`/maintenance/${r.id}/reject`}
                        onDone={refresh}
                      />
                    )}
                    {r.status === 'approved' && can('maintenance_request.edit') && (
                      <button
                        className="btn-light btn-sm"
                        disabled={busy}
                        onClick={() =>
                          run(dispatch(startMaintenance(r.id)).unwrap(), 'Work started')
                        }
                      >
                        Start
                      </button>
                    )}
                    {r.status === 'in_progress' && can('maintenance_request.edit') && (
                      <button
                        className="btn-light btn-sm text-success"
                        onClick={() =>
                          setDone({
                            id: r.id,
                            title: r.title,
                            estimate: r.estimated_cost,
                            actualCost: r.estimated_cost,
                            completedOn: new Date().toISOString().slice(0, 10),
                            vendorName: r.vendor_name || '',
                          })
                        }
                      >
                        Complete
                      </button>
                    )}
                    {['approved', 'in_progress'].includes(r.status) &&
                      can('maintenance_request.cancel') && (
                        <NoteAction
                          danger
                          label="Cancel"
                          title="Cancel work order"
                          path={`/maintenance/${r.id}/cancel`}
                          onDone={refresh}
                        />
                      )}
                    {['requested', 'rejected', 'cancelled'].includes(r.status) &&
                      can('maintenance_request.delete') && (
                        <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                          Delete
                        </button>
                      )}
                  </div>
                ),
              },
              {
                key: 'request_no',
                title: 'Request',
                render: (r: any) => <span className="font-mono text-xs">{r.request_no}</span>,
              },
              {
                key: 'title',
                title: 'Work',
                minWidth: 220,
                render: (r: any) => (
                  <span>
                    <b>{r.title}</b>
                    <span className="block text-xs text-muted">
                      {[r.room_no && `Room ${r.room_no}`, r.complaint_no, r.vendor_name]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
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
                render: (r: any) => (
                  <span title={r.reject_reason || r.cancel_reason || undefined}>
                    <Badge tone={tone(r.status)}>{label(r.status)}</Badge>
                  </span>
                ),
              },
              {
                key: 'estimated_cost',
                title: 'Estimate',
                align: 'right',
                render: (r: any) => inr(r.estimated_cost),
              },
              {
                key: 'actual_cost',
                title: 'Actual',
                align: 'right',
                render: (r: any) =>
                  r.actual_cost == null ? (
                    <span className="text-muted">—</span>
                  ) : (
                    inr(r.actual_cost)
                  ),
              },
              {
                key: 'assigned_to_name',
                title: 'Assigned to',
                render: (r: any) => r.assigned_to_name || <span className="text-muted">—</span>,
              },
              {
                key: 'scheduled_on',
                title: 'Scheduled',
                render: (r: any) => r.scheduled_on || <span className="text-muted">—</span>,
              },
              {
                key: 'created_at',
                title: 'Requested',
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
          wide
          title={form.id ? 'Edit work order' : 'New work order'}
          onClose={() => setForm(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || !form.hostelId || form.title.trim().length < 3}
                onClick={save}
              >
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Work order hostel"
                value={form.hostelId}
                disabled={!!form.id}
                onChange={(e) => {
                  set('hostelId', e.target.value);
                  set('roomId', '');
                  set('complaintId', '');
                  set('assignedToStaffId', '');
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
                aria-label="Work category"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                {MAINT_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" required>
              <Select
                className="input"
                aria-label="Work priority"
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
            <Field label="Estimated cost (₹)">
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                aria-label="Estimated cost"
                value={form.estimatedCost}
                onChange={(e) => set('estimatedCost', e.target.value)}
              />
            </Field>
            <Field label="Vendor / contractor">
              <input
                className="input"
                maxLength={120}
                value={form.vendorName}
                onChange={(e) => set('vendorName', e.target.value)}
              />
            </Field>
            <Field label="Scheduled on">
              <input
                className="input"
                type="date"
                value={form.scheduledOn}
                onChange={(e) => set('scheduledOn', e.target.value)}
              />
            </Field>
            <Field label="Assigned to">
              <Select
                className="input"
                aria-label="Assigned staff"
                value={form.assignedToStaffId}
                onChange={(e) => set('assignedToStaffId', e.target.value)}
              >
                <option value="">Unassigned</option>
                {staffOpts(form.hostelId)}
              </Select>
            </Field>
            {!form.id && (
              <Field label="Linked complaint">
                <Select
                  className="input"
                  aria-label="Linked complaint"
                  value={form.complaintId}
                  onChange={(e) => set('complaintId', e.target.value)}
                >
                  <option value="">None</option>
                  {refs.hostelId === form.hostelId &&
                    refs.complaints
                      .filter((c: any) => ['open', 'in_progress'].includes(c.status))
                      .map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.ticket_no} · {c.title}
                        </option>
                      ))}
                </Select>
              </Field>
            )}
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
        </Modal>
      )}
      {approve && (
        <Modal
          open
          title={`Approve: ${approve.title}`}
          onClose={() => setApprove(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setApprove(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() =>
                  run(
                    dispatch(
                      approveMaintenance({
                        id: approve.id,
                        body: {
                          ...(approve.scheduledOn ? { scheduledOn: approve.scheduledOn } : {}),
                          ...(approve.assignedToStaffId
                            ? { assignedToStaffId: approve.assignedToStaffId }
                            : {}),
                        },
                      }),
                    ).unwrap(),
                    'Work order approved',
                    () => setApprove(null),
                  )
                }
              >
                {busy ? <Spinner /> : 'Approve'}
              </button>
            </>
          }
        >
          <Field label="Scheduled on">
            <input
              className="input"
              type="date"
              value={approve.scheduledOn}
              onChange={(e) => setApprove({ ...approve, scheduledOn: e.target.value })}
            />
          </Field>
          <Field label="Assigned to">
            <Select
              className="input"
              aria-label="Assign staff"
              value={approve.assignedToStaffId}
              onChange={(e) => setApprove({ ...approve, assignedToStaffId: e.target.value })}
            >
              <option value="">Keep as is</option>
              {staffOpts(approve.hostelId)}
            </Select>
          </Field>
        </Modal>
      )}
      {done && (
        <Modal
          open
          title={`Complete: ${done.title}`}
          onClose={() => setDone(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setDone(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || done.actualCost === ''}
                onClick={() =>
                  run(
                    dispatch(
                      completeMaintenance({
                        id: done.id,
                        body: {
                          actualCost: done.actualCost,
                          completedOn: done.completedOn,
                          ...(done.vendorName.trim() ? { vendorName: done.vendorName.trim() } : {}),
                        },
                      }),
                    ).unwrap(),
                    'Work order completed',
                    () => setDone(null),
                  )
                }
              >
                {busy ? <Spinner /> : 'Mark completed'}
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-muted">
            Estimated {inr(done.estimate)}. A completed work order cannot be changed afterwards.
          </p>
          <Field label="Actual cost (₹)" required>
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              aria-label="Actual cost"
              value={done.actualCost}
              onChange={(e) => setDone({ ...done, actualCost: e.target.value })}
            />
          </Field>
          <Field label="Completed on" required>
            <input
              className="input"
              type="date"
              value={done.completedOn}
              onChange={(e) => setDone({ ...done, completedOn: e.target.value })}
            />
          </Field>
          <Field label="Vendor / contractor">
            <input
              className="input"
              maxLength={120}
              value={done.vendorName}
              onChange={(e) => setDone({ ...done, vendorName: e.target.value })}
            />
          </Field>
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.request_no ?? '') } : null}
        entity={'maintenance_request'}
        singular={'work order'}
        onDelete={(id) => dispatch(deleteMaintenance(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Work order deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
