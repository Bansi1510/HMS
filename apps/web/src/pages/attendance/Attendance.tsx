import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAttendanceSummary, fetchRoster, markAttendance } from '../../slices/attendance/thunk';
import { selectAttendanceSummary, selectRoster } from '../../slices/attendance/reducer';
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
import { useOptions } from '../../hooks/useOptions';

type St = 'present' | 'absent' | 'late' | 'leave';
const today = () => new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const BTN: { key: St; label: string; on: string }[] = [
  { key: 'present', label: 'Present', on: 'bg-success text-white border-success' },
  { key: 'late', label: 'Late', on: 'bg-warning text-white border-warning' },
  { key: 'absent', label: 'Absent', on: 'bg-danger text-white border-danger' },
  { key: 'leave', label: 'On leave', on: 'bg-info text-white border-info' },
];

function RollCall({ hostelId, date }: { hostelId: string; date: string }) {
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { can } = useAuth();
  const q = useAppSelector(selectRoster);
  const load = useCallback(
    () => void dispatch(fetchRoster({ hostelId, date })),
    [dispatch, hostelId, date],
  );
  useEffect(load, [load]);
  const [marks, setMarks] = useState<Record<string, { status: St; note: string }>>({});
  useEffect(() => {
    if (!q.data) return;
    setMarks(
      Object.fromEntries(
        q.data.rows
          .filter((r: any) => r.status)
          .map((r: any) => [r.student_id, { status: r.status, note: r.note || '' }]),
      ),
    );
  }, [q.data]);
  const [saving, setSaving] = useState(false);
  const save = () => {
    setSaving(true);
    dispatch(
      markAttendance({
        hostelId,
        date,
        entries: Object.entries(marks).map(([studentId, m]) => ({
          studentId,
          status: m.status,
          note: m.note.trim() || null,
        })),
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
  if (q.status === 'idle' || (q.status === 'loading' && !q.data)) return <Skeleton />;
  if (q.status === 'error') return <ErrorState error={q.error} retry={load} />;
  const rows: any[] = q.data.rows;
  if (!rows.length) return <Empty title="No active students in this hostel" />;
  const count = (s: St) => Object.values(marks).filter((m) => m.status === s).length;
  const set = (id: string, status: St) =>
    setMarks((m) => ({ ...m, [id]: { status, note: m[id]?.note || '' } }));
  const markAll = () =>
    setMarks((m) => {
      const n = { ...m };
      for (const r of rows)
        if (!n[r.student_id])
          n[r.student_id] = { status: r.on_leave ? 'leave' : 'present', note: '' };
      return n;
    });
  const canSave = can('attendance.add') && Object.keys(marks).length > 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <Badge tone="success">Present {count('present')}</Badge>
        <Badge tone="warning">Late {count('late')}</Badge>
        <Badge tone="danger">Absent {count('absent')}</Badge>
        <Badge tone="info">On leave {count('leave')}</Badge>
        <span className="text-xs text-muted">
          {Object.keys(marks).length} of {rows.length} marked
        </span>
        <div className="ml-auto flex gap-2">
          <button className="btn-light btn-sm" onClick={markAll}>
            Mark remaining present
          </button>
          <button className="btn-primary btn-sm" disabled={!canSave || saving} onClick={save}>
            {saving ? <Spinner /> : 'Save attendance'}
          </button>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => {
          const m = marks[r.student_id];
          return (
            <li key={r.student_id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <div className="min-w-[12rem] flex-1">
                <b className="text-heading">{r.name}</b>{' '}
                <span className="text-xs text-muted">{r.admission_no}</span>
                {r.on_leave && <Badge tone="info">approved leave today</Badge>}
              </div>
              <div className="flex gap-1" role="group" aria-label={`Attendance of ${r.name}`}>
                {BTN.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    disabled={b.key === 'leave' && !r.on_leave}
                    aria-pressed={m?.status === b.key}
                    className={`rounded border px-2 py-1 text-xs disabled:opacity-40 ${m?.status === b.key ? b.on : 'border-line bg-card hover:bg-page'}`}
                    onClick={() => set(r.student_id, b.key)}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <input
                className="input w-48"
                placeholder="Note (optional)"
                aria-label={`Note for ${r.name}`}
                maxLength={200}
                value={m?.note || ''}
                disabled={!m}
                onChange={(e) =>
                  setMarks((x) => ({
                    ...x,
                    [r.student_id]: { ...x[r.student_id], note: e.target.value },
                  }))
                }
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Summary({ hostelId }: { hostelId: string }) {
  const [from, setFrom] = useState(ago(29));
  const [to, setTo] = useState(today());
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectAttendanceSummary);
  const load = useCallback(() => {
    if (from <= to) void dispatch(fetchAttendanceSummary({ hostelId, from, to }));
  }, [dispatch, hostelId, from, to]);
  useEffect(load, [load]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <label className="text-xs text-muted">From</label>
        <input
          className="input w-40"
          type="date"
          max={to}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <label className="text-xs text-muted">To</label>
        <input
          className="input w-40"
          type="date"
          min={from}
          max={today()}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {q.status === 'idle' || (q.status === 'loading' && !q.data) ? (
        <Skeleton />
      ) : q.status === 'error' ? (
        <ErrorState error={q.error} retry={load} />
      ) : !q.data?.rows.length ? (
        <Empty title="No students" />
      ) : (
        <Grid
          label="Attendance summary"
          rows={q.data.rows}
          columns={[
            {
              key: 'name',
              title: 'Student',
              render: (r: any) => (
                <span>
                  <b>{r.name}</b> <span className="text-muted">{r.admission_no}</span>
                </span>
              ),
            },
            { key: 'present', title: 'Present', align: 'right', dataType: 'number' },
            { key: 'late', title: 'Late', align: 'right', dataType: 'number' },
            { key: 'absent', title: 'Absent', align: 'right', dataType: 'number' },
            { key: 'leave', title: 'On leave', align: 'right', dataType: 'number' },
            {
              key: 'percentage',
              title: 'Attendance %',
              align: 'right',
              render: (r: any) =>
                r.percentage == null ? (
                  '—'
                ) : (
                  <Badge
                    tone={
                      r.percentage >= 75 ? 'success' : r.percentage >= 60 ? 'warning' : 'danger'
                    }
                  >
                    {r.percentage}%
                  </Badge>
                ),
            },
          ]}
        />
      )}
    </>
  );
}

export default function Attendance() {
  const hostels = useOptions('/hostels', (h) => h.name);
  const [hostelId, setHostelId] = useState('');
  const [date, setDate] = useState(today());
  const [tab, setTab] = useState<'roll' | 'summary'>('roll');
  useEffect(() => {
    if (!hostelId && hostels.opts.length) setHostelId(hostels.opts[0].value);
  }, [hostels.opts, hostelId]);
  return (
    <>
      <PageHeader title="Attendance" trail={['Attendance & Leave']} />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Select
            className="input max-w-[16rem]"
            aria-label="Hostel"
            value={hostelId}
            onChange={(e) => setHostelId(e.target.value)}
          >
            {hostels.opts.length === 0 && <option value="">No hostels</option>}
            {hostels.opts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {tab === 'roll' && (
            <input
              className="input w-44"
              type="date"
              aria-label="Date"
              max={today()}
              value={date}
              onChange={(e) => setDate(e.target.value || today())}
            />
          )}
          <div className="ml-auto flex gap-1">
            {(['roll', 'summary'] as const).map((t) => (
              <button
                key={t}
                className={tab === t ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
                onClick={() => setTab(t)}
              >
                {t === 'roll' ? 'Roll call' : 'Summary'}
              </button>
            ))}
          </div>
        </div>
        {!hostelId ? (
          <Empty title="Choose a hostel" />
        ) : tab === 'roll' ? (
          <RollCall hostelId={hostelId} date={date} />
        ) : (
          <Summary hostelId={hostelId} />
        )}
      </div>
    </>
  );
}
