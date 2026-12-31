import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchMessRoster,
  fetchMessSummary,
  markMessAttendance,
} from '../../slices/messAttendance/thunk';
import { selectMessRoster, selectMessSummary } from '../../slices/messAttendance/reducer';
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
import { Bar, MEALS, cap, today, useHostelPick } from './shared';

function Roll({ hostelId, date, meal }: { hostelId: string; date: string; meal: string }) {
  const { toast } = useToast();
  const { can } = useAuth();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectMessRoster);
  const load = useCallback(
    () => void dispatch(fetchMessRoster({ hostelId, date, meal })),
    [dispatch, hostelId, date, meal],
  );
  useEffect(load, [load]);
  const [taken, setTaken] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (q.data) setTaken(Object.fromEntries(q.data.rows.map((r: any) => [r.student_id, r.taken])));
  }, [q.data]);
  const [saving, setSaving] = useState(false);
  const save = () => {
    setSaving(true);
    dispatch(
      markMessAttendance({
        hostelId,
        date,
        meal,
        entries: q.data.rows
          .filter((r: any) => taken[r.student_id] !== r.taken)
          .map((r: any) => ({ studentId: r.student_id, taken: !!taken[r.student_id] })),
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
  if (q.status === 'error' || !q.data) return <ErrorState error={q.error} retry={load} />;
  const rows: any[] = q.data.rows;
  if (!rows.length) return <Empty title={`No students are subscribed to ${meal} on this date`} />;
  const count = Object.values(taken).filter(Boolean).length;
  const changed = rows.some((r) => taken[r.student_id] !== r.taken);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2">
        <Badge tone="success">{count} taken</Badge>
        <Badge tone="muted">{rows.length - count} not yet</Badge>
        <button
          className="btn-light btn-sm"
          onClick={() => setTaken(Object.fromEntries(rows.map((r) => [r.student_id, true])))}
        >
          Mark all taken
        </button>
        <button
          className="btn-primary btn-sm ml-auto"
          disabled={!changed || saving || !can('mess_attendance.add')}
          onClick={save}
        >
          {saving ? <Spinner /> : 'Save'}
        </button>
      </div>
      <Grid
        label="Mess roll"
        rows={rows.map((r) => ({ ...r, id: r.student_id }))}
        columns={[
          {
            key: 'name',
            title: 'Student',
            render: (r: any) => (
              <span>
                <b>{r.name}</b> <span className="text-muted">{r.admission_no}</span>
                {r.on_leave && (
                  <span className="ml-2">
                    <Badge tone="info">on leave</Badge>
                  </span>
                )}
              </span>
            ),
          },
          {
            key: 'taken',
            title: 'Had the meal',
            align: 'right',
            sortable: false,
            render: (r: any) => (
              <input
                type="checkbox"
                className="h-5 w-5"
                aria-label={`${r.name} had ${meal}`}
                checked={!!taken[r.student_id]}
                onChange={(e) => setTaken((t) => ({ ...t, [r.student_id]: e.target.checked }))}
              />
            ),
          },
        ]}
      />
    </>
  );
}

function Summary({ hostelId }: { hostelId: string }) {
  const [from, setFrom] = useState(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today());
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectMessSummary);
  const load = useCallback(
    () => void dispatch(fetchMessSummary({ hostelId, from, to })),
    [dispatch, hostelId, from, to],
  );
  useEffect(load, [load]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <input
          className="input w-44"
          type="date"
          aria-label="From"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <input
          className="input w-44"
          type="date"
          aria-label="To"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        {q.data &&
          MEALS.map((m) => (
            <Badge key={m} tone="info">
              {cap(m)}: {q.data.totals[m]}
            </Badge>
          ))}
      </div>
      {q.status === 'idle' || (q.status === 'loading' && !q.data) ? (
        <Skeleton />
      ) : q.status === 'error' || !q.data ? (
        <ErrorState error={q.error} retry={load} />
      ) : !q.data.rows.length ? (
        <Empty title="No meals marked in this period" />
      ) : (
        <Grid
          label="Mess summary"
          rows={q.data.rows.map((r: any) => ({ ...r, id: r.date }))}
          columns={[
            { key: 'date', title: 'Date', render: (r: any) => r.date },
            ...MEALS.map((m) => ({
              key: m,
              title: cap(m),
              align: 'right' as const,
              render: (r: any) => r[m],
            })),
          ]}
        />
      )}
    </>
  );
}

export default function MessAttendance() {
  const { hostelId, select } = useHostelPick();
  const [date, setDate] = useState(today());
  const [meal, setMeal] = useState<string>('lunch');
  const [tab, setTab] = useState<'roll' | 'summary'>('roll');
  return (
    <>
      <PageHeader title="Mess attendance" trail={['Mess']} />
      <div className="card">
        <Bar>
          {select}
          {tab === 'roll' && (
            <>
              <input
                className="input w-44"
                type="date"
                aria-label="Date"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value || today())}
              />
              <div className="flex gap-1">
                {MEALS.map((m) => (
                  <button
                    key={m}
                    className={meal === m ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
                    onClick={() => setMeal(m)}
                  >
                    {cap(m)}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="ml-auto flex gap-1">
            {(['roll', 'summary'] as const).map((t) => (
              <button
                key={t}
                className={tab === t ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
                onClick={() => setTab(t)}
              >
                {t === 'roll' ? 'Meal roll' : 'Summary'}
              </button>
            ))}
          </div>
        </Bar>
        {!hostelId ? (
          <Empty title="Choose a hostel" />
        ) : tab === 'roll' ? (
          <Roll hostelId={hostelId} date={date} meal={meal} />
        ) : (
          <Summary hostelId={hostelId} />
        )}
      </div>
    </>
  );
}
