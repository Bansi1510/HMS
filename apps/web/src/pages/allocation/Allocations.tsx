import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Link } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import { useOptions } from '../../hooks/useOptions';
import { invalidateOptions } from '../../slices/options/reducer';
import {
  allocateBed,
  allocationAction,
  checkInAllocation,
  fetchAllocations,
  fetchFreeBeds,
  transferAllocation,
  updateAllocationRent,
} from '../../slices/allocation/thunk';
import { selectAllocations, selectFreeBeds } from '../../slices/allocation/reducer';
import { searchStudents } from '../../slices/studentPicker/thunk';
import { selectPicked } from '../../slices/studentPicker/reducer';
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
  const dispatch = useAppDispatch();
  const enabled = text.trim().length >= 2;
  const q = useAppSelector(selectPicked(text, status));
  useEffect(() => {
    if (enabled) void dispatch(searchStudents({ q: text, status }));
  }, [dispatch, enabled, text, status]);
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
          {!q || (q.status === 'loading' && !q.rows.length) ? (
            <li className="p-2">
              <Spinner />
            </li>
          ) : !q.rows.length ? (
            <li className="p-2 text-muted">No matching students</li>
          ) : (
            q.rows.map((s) => (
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
  const dispatch = useAppDispatch();
  const fb = useAppSelector(selectFreeBeds);
  useEffect(() => {
    if (hostel) void dispatch(fetchFreeBeds(hostel));
  }, [dispatch, hostel]);
  const beds = {
    isLoading: !!hostel && fb.status === 'loading' && !fb.data.length,
    rows: hostel ? fb.data : undefined,
  };
  const go = useAction(
    () =>
      dispatch(
        allocateBed({
          studentId: student.id,
          bedId,
          ...(start ? { startDate: start } : {}),
          ...(rent ? { rent: Number(rent) } : {}),
        }),
      ).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Bed allocated');
        onClose();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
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
        <Select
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
        </Select>
      </Field>
      <Field label="Available bed" required>
        <Select
          className="input"
          disabled={!hostel}
          value={bedId}
          onChange={(e) => setBedId(e.target.value)}
        >
          <option value="">
            {beds.isLoading ? 'Loading…' : beds.rows?.length === 0 ? 'No free beds' : 'Select…'}
          </option>
          {beds.rows?.map((b) => (
            <option key={b.id} value={b.id}>
              Room {b.room_no} · Bed {b.bed_no}
            </option>
          ))}
        </Select>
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
  const dispatch = useAppDispatch();
  const fb = useAppSelector(selectFreeBeds);
  useEffect(() => {
    if (act.kind === 'transfer') void dispatch(fetchFreeBeds(''));
  }, [dispatch, act.kind]);
  const beds = {
    isLoading: act.kind === 'transfer' && fb.status === 'loading' && !fb.data.length,
    data: act.kind === 'transfer' ? { rows: fb.data } : undefined,
  };
  const go = useAction(
    (): Promise<any> =>
      act.kind === 'rent'
        ? dispatch(updateAllocationRent({ id: act.row.id, rent: Number(rent) })).unwrap()
        : act.kind === 'transfer'
          ? dispatch(transferAllocation({ id: act.row.id, bedId, reason })).unwrap()
          : dispatch(
              allocationAction({
                id: act.row.id,
                kind: act.kind,
                body: { reason, ...(act.kind === 'vacate' && out ? { checkOutDate: out } : {}) },
              }),
            ).unwrap(),
    {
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
    },
  );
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
          <Select className="input" value={bedId} onChange={(e) => setBedId(e.target.value)}>
            <option value="">Select…</option>
            {beds.data?.rows.map((b) => (
              <option key={b.id} value={b.id}>
                {b.hostel_name} · Room {b.room_no} · Bed {b.bed_no}
              </option>
            ))}
          </Select>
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
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [status, setStatus] = useState('active');
  const [hostelId, setHostelId] = useState('');
  const [search, setSearch] = useState('');
  const [alloc, setAlloc] = useState(false);
  const [act, setAct] = useState<Act>(null);
  const hostels = useOptions('/hostels', (r) => r.name);
  const q = useAppSelector(selectAllocations);
  const load = useCallback(
    () => void dispatch(fetchAllocations({ page, limit: pageSize, status, hostelId, q: search })),
    [dispatch, pageSize, page, status, hostelId, search],
  );
  useEffect(() => load(), [load]);
  const refresh = () => {
    load();
    dispatch(invalidateOptions(undefined));
  };
  const checkIn = useAction((r: any) => dispatch(checkInAllocation(r.id)).unwrap(), {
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
          <Select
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
          </Select>
          <Select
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
          </Select>
        </div>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.meta) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={load} />
        ) : !q.data.rows.length ? (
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
