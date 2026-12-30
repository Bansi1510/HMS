import { useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { useOptions } from '../infrastructure/Resource';

const date = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
export const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
const tone = (s: string) =>
  (
    ({ active: 'success', reserved: 'info', ended: 'muted', cancelled: 'muted' }) as Record<
      string,
      any
    >
  )[s] || 'muted';

/** Type-ahead student search (server-side; works for thousands of students). */
export function StudentPicker({
  value,
  onChange,
  status = 'active',
}: {
  value: any;
  onChange: (s: any) => void;
  status?: string;
}) {
  const [text, setText] = useState('');
  const q = useQuery({
    queryKey: ['student-pick', text, status],
    queryFn: () => api<{ rows: any[] }>(`/students${qs({ q: text, status, limit: 8 })}`),
    enabled: text.trim().length >= 2,
    staleTime: 15_000,
  });
  if (value)
    return (
      <div className="flex items-center justify-between rounded border border-line p-2">
        <span>
          <b>{value.full_name}</b> <span className="text-muted">{value.admission_no}</span>
        </span>
        <button className="btn-light btn-sm" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  return (
    <div>
      <input
        className="input"
        placeholder="Type a name, admission no. or mobile…"
        aria-label="Search student"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim().length >= 2 && (
        <ul className="mt-1 max-h-48 overflow-auto rounded border border-line">
          {q.isLoading ? (
            <li className="p-2">
              <Spinner />
            </li>
          ) : !q.data?.rows.length ? (
            <li className="p-2 text-muted">No matching students</li>
          ) : (
            q.data.rows.map((s) => (
              <li key={s.id}>
                <button
                  className="w-full px-3 py-2 text-left hover:bg-page"
                  onClick={() => onChange(s)}
                >
                  {s.full_name}{' '}
                  <span className="text-muted">
                    · {s.admission_no} · {s.gender}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function AllocateModal({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [student, setStudent] = useState<any>(null);
  const [hostel, setHostel] = useState('');
  const [bedId, setBedId] = useState('');
  const [start, setStart] = useState('');
  const [rent, setRent] = useState('');
  const hostels = useOptions('/hostels', (r) => `${r.name} (${r.type})`);
  const beds = useQuery({
    queryKey: ['free-beds', hostel],
    queryFn: () =>
      api<{ rows: any[] }>(`/beds${qs({ status: 'available', hostelId: hostel, limit: 100 })}`),
    enabled: !!hostel,
  });
  const go = useMutation({
    mutationFn: () =>
      api('/allocations', {
        body: {
          studentId: student.id,
          bedId,
          ...(start ? { startDate: start } : {}),
          ...(rent ? { rent: Number(rent) } : {}),
        },
      }),
    onSuccess: () => {
      toast('success', 'Bed allocated');
      onClose();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Allocate a bed"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={go.isPending || !student || !bedId}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : 'Allocate'}
          </button>
        </>
      }
    >
      <Field label="Student" required>
        <StudentPicker value={student} onChange={setStudent} />
      </Field>
      <Field label="Hostel" required>
        <select
          className="input"
          value={hostel}
          onChange={(e) => {
            setHostel(e.target.value);
            setBedId('');
          }}
        >
          <option value="">Select…</option>
          {hostels.opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Available bed" required>
        <select
          className="input"
          disabled={!hostel}
          value={bedId}
          onChange={(e) => setBedId(e.target.value)}
        >
          <option value="">
            {beds.isLoading
              ? 'Loading…'
              : beds.data?.rows.length === 0
                ? 'No free beds'
                : 'Select…'}
          </option>
          {beds.data?.rows.map((b) => (
            <option key={b.id} value={b.id}>
              Room {b.room_no} · Bed {b.bed_no}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Start date">
          <input
            className="input"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="Monthly rent (₹)">
          <input
            className="input"
            type="number"
            min={0}
            step="0.01"
            placeholder="Room type default"
            value={rent}
            onChange={(e) => setRent(e.target.value)}
          />
        </Field>
      </div>
      <p className="text-xs text-muted">
        A future start date reserves the bed; it becomes occupied at check-in.
      </p>
    </Modal>
  );
}
type Act = { kind: 'vacate' | 'cancel' | 'transfer' | 'rent'; row: any } | null;
function ActionModal({ act, onClose }: { act: NonNullable<Act>; onClose: () => void }) {
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [bedId, setBedId] = useState('');
  const [out, setOut] = useState('');
  const [rent, setRent] = useState(String(act.row.rent));
  const beds = useQuery({
    queryKey: ['free-beds', act.row.hostel_id, 'transfer'],
    queryFn: () => api<{ rows: any[] }>(`/beds${qs({ status: 'available', limit: 100 })}`),
    enabled: act.kind === 'transfer',
  });
  const go = useMutation({
    mutationFn: () =>
      act.kind === 'rent'
        ? api(`/allocations/${act.row.id}`, { method: 'PATCH', body: { rent: Number(rent) } })
        : act.kind === 'transfer'
          ? api(`/allocations/${act.row.id}/transfer`, { body: { bedId, reason } })
          : api(`/allocations/${act.row.id}/${act.kind}`, {
              body: { reason, ...(act.kind === 'vacate' && out ? { checkOutDate: out } : {}) },
            }),
    onSuccess: (r: any) => {
      toast(
        'success',
        act.kind === 'vacate' && Number(r.depositHeld) > 0
          ? `Vacated. Security deposit held: ${inr(r.depositHeld)} — settle it under Deposits.`
          : 'Done',
      );
      onClose();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const title = {
    vacate: 'Vacate (check out)',
    cancel: 'Cancel reservation',
    transfer: 'Transfer to another bed',
    rent: 'Edit rent',
  }[act.kind];
  const need = act.kind !== 'rent';
  return (
    <Modal
      open
      onClose={onClose}
      title={`${title} — ${act.row.student_name}`}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            disabled={
              go.isPending ||
              (need && reason.trim().length < 5) ||
              (act.kind === 'transfer' && !bedId)
            }
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : 'Confirm'}
          </button>
        </>
      }
    >
      {act.kind === 'transfer' && (
        <Field label="New bed" required>
          <select className="input" value={bedId} onChange={(e) => setBedId(e.target.value)}>
            <option value="">Select…</option>
            {beds.data?.rows.map((b) => (
              <option key={b.id} value={b.id}>
                {b.hostel_name} · Room {b.room_no} · Bed {b.bed_no}
              </option>
            ))}
          </select>
        </Field>
      )}
      {act.kind === 'vacate' && (
        <Field label="Check-out date">
          <input
            className="input"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            value={out}
            onChange={(e) => setOut(e.target.value)}
          />
        </Field>
      )}
      {act.kind === 'rent' ? (
        <Field label="Monthly rent (₹)">
          <input
            className="input"
            type="number"
            min={0}
            step="0.01"
            value={rent}
            onChange={(e) => setRent(e.target.value)}
          />
        </Field>
      ) : (
        <Field label="Reason (recorded)" required>
          <input
            className="input"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      )}
    </Modal>
  );
}
export default function Allocations() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('active');
  const [hostelId, setHostelId] = useState('');
  const [search, setSearch] = useState('');
  const [alloc, setAlloc] = useState(false);
  const [act, setAct] = useState<Act>(null);
  const hostels = useOptions('/hostels', (r) => r.name);
  const q = useQuery({
    queryKey: ['allocations', page, status, hostelId, search],
    queryFn: () =>
      api<{ rows: any[]; meta: any }>(
        `/allocations${qs({ page, limit: 10, status, hostelId, q: search })}`,
      ),
    placeholderData: (p) => p,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['allocations'] });
    void qc.invalidateQueries({ queryKey: ['free-beds'] });
    void qc.invalidateQueries({ queryKey: ['opts'] });
  };
  const checkIn = useMutation({
    mutationFn: (r: any) => api(`/allocations/${r.id}/check-in`, { body: {} }),
    onSuccess: () => {
      toast('success', 'Checked in');
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <>
      <PageHeader
        title="Room Allocation"
        trail={['Allocation']}
        actions={
          can('allocation.allocate_bed') && (
            <button className="btn-primary" onClick={() => setAlloc(true)}>
              Allocate bed
            </button>
          )
        }
      />
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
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
          <select
            className="input max-w-[170px]"
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {['active', 'reserved', 'ended', 'cancelled'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            className="input max-w-[200px]"
            aria-label="Hostel"
            value={hostelId}
            onChange={(e) => {
              setHostelId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All hostels</option>
            {hostels.opts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.rows.length ? (
          <Empty title="No allocations found" />
        ) : (
          <>
            <Grid
              label="Allocations"
              rows={q.data.rows}
              columns={[
                {
                  key: 'student_name',
                  title: 'Student',
                  minWidth: 170,
                  render: (r: any) => (
                    <>
                      <Link className="font-medium text-primary" to={`/students/${r.student_id}`}>
                        {r.student_name}
                      </Link>
                      <div className="text-xs text-muted">{r.admission_no}</div>
                    </>
                  ),
                },
                { key: 'hostel_name', title: 'Hostel' },
                {
                  key: 'room_no',
                  title: 'Room / bed',
                  render: (r: any) => `${r.room_no} · ${r.bed_no}`,
                },
                {
                  key: 'start_date',
                  title: 'From',
                  dataType: 'string',
                  render: (r: any) => date(r.start_date),
                },
                { key: 'end_date', title: 'To', render: (r: any) => date(r.end_date) },
                { key: 'rent', title: 'Rent', align: 'right', render: (r: any) => inr(r.rent) },
                {
                  key: 'status',
                  title: 'Status',
                  width: 110,
                  render: (r: any) => <Badge tone={tone(r.status)}>{r.status}</Badge>,
                },
                {
                  key: '_actions',
                  title: 'Actions',
                  align: 'right',
                  sortable: false,
                  fixed: 'right',
                  minWidth: 230,
                  render: (r: any) => (
                    <div className="flex flex-wrap justify-end gap-1">
                      {r.status === 'reserved' && can('allocation.allocate_bed') && (
                        <button className="btn-light btn-sm" onClick={() => checkIn.mutate(r)}>
                          Check in
                        </button>
                      )}
                      {r.status === 'reserved' && can('allocation.cancel') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setAct({ kind: 'cancel', row: r })}
                        >
                          Cancel
                        </button>
                      )}
                      {r.status === 'active' && can('allocation.transfer_student') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setAct({ kind: 'transfer', row: r })}
                        >
                          Transfer
                        </button>
                      )}
                      {r.status === 'active' && can('allocation.vacate_student') && (
                        <button
                          className="btn-light btn-sm text-danger"
                          onClick={() => setAct({ kind: 'vacate', row: r })}
                        >
                          Vacate
                        </button>
                      )}
                      {['active', 'reserved'].includes(r.status) && can('allocation.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setAct({ kind: 'rent', row: r })}
                        >
                          Rent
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
      {alloc && (
        <AllocateModal
          onClose={() => {
            setAlloc(false);
            refresh();
          }}
        />
      )}
      {act && (
        <ActionModal
          act={act}
          onClose={() => {
            setAct(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
