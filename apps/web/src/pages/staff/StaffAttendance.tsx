import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchStaffRoster,
  fetchStaffSummary,
  markStaffAttendance,
} from '../../slices/staffAttendance/thunk';
import { selectStaffRoster, selectStaffSummary } from '../../slices/staffAttendance/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import {
  Badge,
  Empty,
  ErrorState,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { ATT_STATUS, Bar, label, statusTone, thisMonth, today, useHostelPick } from './shared';

type Mark = { status: string; checkIn: string; checkOut: string };

function Roll({ hostelId, date }: { hostelId: string; date: string }) {
  const { toast } = useToast();
  const { can } = useAuth();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectStaffRoster);
  const load = useCallback(
    () => void dispatch(fetchStaffRoster({ hostelId, date })),
    [dispatch, hostelId, date],
  );
  useEffect(load, [load]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  useEffect(() => {
    if (q.data)
      setMarks(
        Object.fromEntries(
          q.data.rows.map((r: any) => [
            r.staff_id,
            { status: r.status || '', checkIn: r.check_in || '', checkOut: r.check_out || '' },
          ]),
        ),
      );
  }, [q.data]);
  const [saving, setSaving] = useState(false);
  if (q.status === 'idle' || (q.status === 'loading' && !q.data)) return <Skeleton />;
  if (q.status === 'error' || !q.data) return <ErrorState error={q.error} retry={load} />;
  const rows: any[] = q.data.rows;
  if (!rows.length) return <Empty title="No active staff in this hostel on that date" />;
  const dirty = (r: any) => {
    const m = marks[r.staff_id];
    return (
      !!m?.status &&
      (m.status !== (r.status || '') ||
        m.checkIn !== (r.check_in || '') ||
        m.checkOut !== (r.check_out || ''))
    );
  };
  const changed = rows.filter(dirty);
  const set = (id: string, patch: Partial<Mark>) =>
    setMarks((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
  const save = () => {
    setSaving(true);
    dispatch(
      markStaffAttendance({
        hostelId,
        date,
        entries: changed.map((r) => {
          const m = marks[r.staff_id];
          return {
            staffId: r.staff_id,
            status: m.status,
            checkIn: m.checkIn || null,
            checkOut: m.checkOut || null,
          };
        }),
      }),
    )
      .unwrap()
      .then((r: any) => {
        toast('success', r.saved ? `Saved ${r.saved} change(s)` : 'Nothing changed');
        load();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  const count = (s: string) => Object.values(marks).filter((m) => m.status === s).length;
  const unmarked = rows.filter((r) => !marks[r.staff_id]?.status).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <Badge tone="success">{count('present')} present</Badge>
        <Badge tone="warning">{count('half_day')} half day</Badge>
        <Badge tone="info">{count('leave')} leave</Badge>
        <Badge tone="danger">{count('absent')} absent</Badge>
        <Badge tone="muted">{unmarked} not marked</Badge>
        <button
          className="btn-light btn-sm"
          onClick={() =>
            setMarks((m) =>
              Object.fromEntries(
                rows.map((r) => [
                  r.staff_id,
                  { ...(m[r.staff_id] || { checkIn: '', checkOut: '' }), status: 'present' },
                ]),
              ),
            )
          }
        >
          Mark all present
        </button>
        <button
          className="btn-primary btn-sm ml-auto"
          disabled={!changed.length || saving || !can('staff_attendance.add')}
          onClick={save}
        >
          {saving ? <Spinner /> : `Save${changed.length ? ` (${changed.length})` : ''}`}
        </button>
      </div>
      <Grid
        label="Staff roll call"
        rows={rows.map((r) => ({ ...r, id: r.staff_id }))}
        columns={[
          {
            key: 'name',
            title: 'Staff',
            render: (r: any) => (
              <span>
                <b>{r.name}</b> <span className="text-muted">{r.employee_code}</span>
              </span>
            ),
          },
          { key: 'designation', title: 'Role', render: (r: any) => label(r.designation) },
          {
            key: '_status',
            title: 'Attendance',
            sortable: false,
            render: (r: any) => (
              <Select
                className="input w-36"
                aria-label={`${r.name} attendance`}
                value={marks[r.staff_id]?.status || ''}
                onChange={(e) => set(r.staff_id, { status: e.target.value })}
              >
                <option value="">Not marked</option>
                {ATT_STATUS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            ),
          },
          {
            key: '_in',
            title: 'In',
            sortable: false,
            render: (r: any) => (
              <input
                type="time"
                className="input w-32"
                aria-label={`${r.name} check in`}
                value={marks[r.staff_id]?.checkIn || ''}
                onChange={(e) => set(r.staff_id, { checkIn: e.target.value })}
              />
            ),
          },
          {
            key: '_out',
            title: 'Out',
            sortable: false,
            render: (r: any) => (
              <input
                type="time"
                className="input w-32"
                aria-label={`${r.name} check out`}
                value={marks[r.staff_id]?.checkOut || ''}
                onChange={(e) => set(r.staff_id, { checkOut: e.target.value })}
              />
            ),
          },
        ]}
      />
    </>
  );
}

function Summary({ hostelId, month }: { hostelId: string; month: string }) {
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectStaffSummary);
  const load = useCallback(
    () => void dispatch(fetchStaffSummary({ hostelId, month })),
    [dispatch, hostelId, month],
  );
  useEffect(load, [load]);
  if (q.status === 'idle' || (q.status === 'loading' && !q.data)) return <Skeleton />;
  if (q.status === 'error' || !q.data) return <ErrorState error={q.error} retry={load} />;
  if (!q.data.rows.length) return <Empty title="No active staff" />;
  return (
    <Grid
      label="Staff attendance summary"
      rows={q.data.rows.map((r: any) => ({ ...r, id: r.staff_id }))}
      columns={[
        {
          key: 'name',
          title: 'Staff',
          render: (r: any) => (
            <span>
              <b>{r.name}</b> <span className="text-muted">{r.employee_code}</span>
            </span>
          ),
        },
        { key: 'designation', title: 'Role', render: (r: any) => label(r.designation) },
        { key: 'present', title: 'Present', align: 'right', render: (r: any) => r.present },
        { key: 'half_day', title: 'Half day', align: 'right', render: (r: any) => r.half_day },
        { key: 'leave', title: 'Leave', align: 'right', render: (r: any) => r.leave },
        { key: 'absent', title: 'Absent', align: 'right', render: (r: any) => r.absent },
        {
          key: 'marked',
          title: `Marked (of ${q.data.days_in_month})`,
          align: 'right',
          render: (r: any) => r.marked,
        },
        {
          key: 'paid_days',
          title: 'Paid days',
          align: 'right',
          render: (r: any) => <b>{r.paid_days}</b>,
        },
      ]}
    />
  );
}

export default function StaffAttendance() {
  const { hostelId, select } = useHostelPick();
  const [date, setDate] = useState(today());
  const [month, setMonth] = useState(thisMonth());
  const [tab, setTab] = useState<'roll' | 'summary'>('roll');
  return (
    <>
      <PageHeader title="Staff attendance" trail={['Staff']} />
      <div className="card">
        <Bar>
          {select}
          {tab === 'roll' ? (
            <input
              className="input w-44"
              type="date"
              aria-label="Date"
              max={today()}
              value={date}
              onChange={(e) => setDate(e.target.value || today())}
            />
          ) : (
            <input
              className="input w-44"
              type="month"
              aria-label="Month"
              value={month}
              onChange={(e) => setMonth(e.target.value || thisMonth())}
            />
          )}
          <div className="ml-auto flex gap-1">
            {(['roll', 'summary'] as const).map((t) => (
              <button
                key={t}
                className={tab === t ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
                onClick={() => setTab(t)}
              >
                {t === 'roll' ? 'Roll call' : 'Monthly summary'}
              </button>
            ))}
          </div>
        </Bar>
        {!hostelId ? (
          <Empty title="Choose a hostel" />
        ) : tab === 'roll' ? (
          <Roll hostelId={hostelId} date={date} />
        ) : (
          <Summary hostelId={hostelId} month={month} />
        )}
      </div>
    </>
  );
}
