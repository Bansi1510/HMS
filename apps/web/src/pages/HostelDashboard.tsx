import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchHostelDashboard } from '../slices/hostelDashboard/thunk';
import { selectHostelDashboard } from '../slices/hostelDashboard/reducer';
import { supportSession } from '../lib/support';
import { Icon } from '../components/ui/Icon';
import {
  Card,
  COLORS,
  Combo,
  Donut,
  HBars,
  Lines,
  Meter,
  Polar,
  Radial,
  Tile as MiniTile,
} from '../components/ui/Charts';
import {
  InsightsNote,
  OpsInsights,
  RangeSelect,
  visibleInsights,
} from '../components/dashboard/Insights';
import type { DashboardRange } from '../service/dashboard.service';
import { Badge, ErrorState, PageHeader, Skeleton } from '../components/ui/Common';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(v));
const inrShort = (v: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(v);
const dm = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const C = COLORS;
const G = {
  violet: 'linear-gradient(135deg,#7c5cfc,#4f46e5)',
  blue: 'linear-gradient(135deg,#38bdf8,#2563eb)',
  green: 'linear-gradient(135deg,#34d399,#059669)',
  orange: 'linear-gradient(135deg,#fbbf24,#f97316)',
};

function Tile({
  label,
  value,
  sub,
  icon,
  tone,
  to,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: string;
  tone: string;
  to?: string;
}) {
  const body = (
    <div
      className="relative flex items-center gap-4 overflow-hidden rounded-lg p-5 text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-lg"
      style={{ background: tone }}
    >
      <span className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/15" />
      <span className="absolute -bottom-8 right-8 h-20 w-20 rounded-full bg-white/10" />
      <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/25">
        <Icon name={icon} size={24} />
      </div>
      <div className="relative min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-white/80">
          {label}
        </p>
        <p className="text-2xl font-semibold">{value}</p>
        {sub && <p className="truncate text-xs text-white/80">{sub}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

/** Small white stat with a coloured edge. */
function Stat({
  label,
  value,
  sub,
  color,
  to,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  color: string;
  to?: string;
}) {
  const el = (
    <div
      className="card flex h-full flex-col justify-center border-l-4 px-4 py-3 transition hover:shadow-card"
      style={{ borderLeftColor: color }}
    >
      <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="text-xl font-semibold text-heading">{value}</p>
      {sub && <p className="truncate text-xs text-muted">{sub}</p>}
    </div>
  );
  return to ? <Link to={to}>{el}</Link> : el;
}
/** Ranked rows with a bar: label, value text, share. */
function Ranked({
  rows,
  color,
  empty,
}: {
  rows: { label: string; text: string; pct: number }[];
  color: string;
  empty: string;
}) {
  if (!rows.length) return <p className="m-auto py-6 text-center text-muted">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="truncate font-medium capitalize text-heading">{r.label}</span>
            <span className="shrink-0 text-xs text-muted">{r.text}</span>
          </div>
          <Meter pct={r.pct} color={color} />
        </li>
      ))}
    </ul>
  );
}
const MODE_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'];
const ROOM_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];
const EXP_COLORS = ['#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899', '#3b82f6'];
const MEAL_COLORS = ['#f59e0b', '#10b981', '#ec4899', '#6366f1'];
function Avatar({ name, color = '#6366f1' }: { name: string; color?: string }) {
  const ini = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
      style={{ background: `linear-gradient(135deg, ${color}, ${color}aa)` }}
    >
      {ini}
    </span>
  );
}
const AGE_COLORS = ['#10b981', '#f59e0b', '#f97316', '#ef4444'];
const pctOf = (a: number, b: number) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);

/** One hostel at a glance. Sections appear according to the viewer's rights for this hostel. */
export default function HostelDashboard() {
  const { id } = useParams();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectHostelDashboard);
  const [range, setRange] = useState<DashboardRange>('month');
  const load = useCallback(() => {
    if (id) void dispatch(fetchHostelDashboard({ id, range }));
  }, [dispatch, id, range]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  const d = q.data;
  const sup = supportSession.get();
  const fin = d?.finance;
  const fi = d?.financeInsights;
  const billedNow = fi ? Number(fi.billedSeries[fi.billedSeries.length - 1]?.amount || 0) : 0;
  const collectedNow = fin?.collectedThisMonth != null ? Number(fin.collectedThisMonth) : null;
  const rate =
    collectedNow != null && billedNow > 0
      ? Math.min(100, Math.round((collectedNow / billedNow) * 100))
      : null;
  const noWidgets = d && visibleInsights(d).length === 0;
  return (
    <>
      <PageHeader
        title={d ? d.hostel.name : 'Hostel dashboard'}
        actions={
          <div className="flex gap-2">
            <RangeSelect value={range} onChange={setRange} />
            <Link className="btn-light btn-sm" to="/?all=1">
              All hostels
            </Link>
            <button className="btn-light btn-sm" onClick={load} disabled={q.status === 'loading'}>
              {q.status === 'loading' ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        }
      />
      {q.status === 'idle' || (q.status === 'loading' && !d) ? (
        <Skeleton rows={8} />
      ) : q.status === 'error' ? (
        <ErrorState error={q.error} retry={load} />
      ) : (
        d && (
          <>
            <div
              className="relative mb-4 flex flex-wrap items-center gap-4 overflow-hidden rounded-lg p-6 text-white shadow-card"
              style={{ background: 'linear-gradient(120deg,#4f46e5 0%,#7c3aed 50%,#ec4899 100%)' }}
            >
              <span className="absolute -right-10 -top-16 h-52 w-52 rounded-full bg-white/10" />
              <span className="absolute bottom-[-60px] right-40 h-40 w-40 rounded-full bg-white/10" />
              <div className="relative grid h-14 w-14 place-items-center rounded-full bg-white/25">
                <Icon name="building" size={24} />
              </div>
              <div className="relative min-w-0 flex-1">
                <h5 className="text-xl font-semibold text-white">{d.hostel.name}</h5>
                <p className="text-white/85">
                  {d.hostel.code} · <span className="capitalize">{d.hostel.type}</span> ·{' '}
                  <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs font-medium capitalize text-white">
                    {d.hostel.status}
                  </span>
                  {sup ? ' · viewing as System Admin' : ''}
                </p>
              </div>
              <div className="relative flex flex-wrap gap-6 text-right">
                {rate != null && (
                  <div>
                    <p className="text-2xl font-semibold">{rate}%</p>
                    <p className="text-xs text-white/80">collected of billed this month</p>
                  </div>
                )}
                {d.attendance?.today.pct != null && (
                  <div>
                    <p className="text-2xl font-semibold">{d.attendance.today.pct}%</p>
                    <p className="text-xs text-white/80">present today</p>
                  </div>
                )}
              </div>
            </div>

            <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {d.beds && (
                <Tile
                  label="Occupancy"
                  value={`${d.beds.occupancyPct}%`}
                  sub={`${d.beds.occupied + d.beds.reserved} of ${d.beds.total - d.beds.maintenance} usable beds`}
                  icon="bed"
                  tone={G.violet}
                  to="/allocations"
                />
              )}
              {d.students && (
                <Tile
                  label="Students"
                  value={d.students.active}
                  sub={`${d.students.newThisMonth} new this month`}
                  icon="users"
                  tone={G.blue}
                  to="/students"
                />
              )}
              {d.attendance && (
                <Tile
                  label="Attendance today"
                  value={d.attendance.today.pct == null ? '—' : `${d.attendance.today.pct}%`}
                  sub={`${d.attendance.today.marked} of ${d.attendance.students} marked`}
                  icon="calendar-check"
                  tone={G.green}
                  to="/attendance"
                />
              )}
              {fin?.outstanding != null && (
                <Tile
                  label="Fees outstanding"
                  value={inr(fin.outstanding)}
                  sub={`${fin.overdueCount} overdue · ${inr(fin.overdueAmount)}`}
                  icon="wallet"
                  tone={G.orange}
                  to="/fees/invoices"
                />
              )}
            </div>

            <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              {collectedNow != null && (
                <Stat
                  label="Collected this month"
                  value={inr(collectedNow)}
                  sub={fin.openFines != null ? `${fin.openFines} open fine(s)` : undefined}
                  color="#10b981"
                  to="/fees/payments"
                />
              )}
              {fi && (
                <Stat
                  label="Billed this month"
                  value={inr(billedNow)}
                  sub={rate != null ? `${rate}% collected` : undefined}
                  color="#6366f1"
                  to="/fees/invoices"
                />
              )}
              {d.expenses && (
                <Stat
                  label="Expenses this month"
                  value={inr(d.expenses.approvedThisMonth)}
                  sub={`${d.expenses.pending} awaiting approval`}
                  color="#ef4444"
                  to="/expenses"
                />
              )}
              {d.mess && (
                <Stat
                  label="Mess subscribers"
                  value={d.mess.subscribers}
                  sub={`${inr(d.mess.monthlyRevenue)} / month`}
                  color="#ec4899"
                  to="/mess/subscriptions"
                />
              )}
              {d.visitors && (
                <Stat
                  label="Visitors today"
                  value={d.visitors.today}
                  sub={`${d.visitors.inside} inside · ${d.visitors.pending} pending`}
                  color="#06b6d4"
                  to="/visitors"
                />
              )}
              {d.leaves && (
                <Stat
                  label="Leave"
                  value={d.leaves.onLeaveToday}
                  sub={`on leave today · ${d.leaves.pending} to decide`}
                  color="#f59e0b"
                  to="/leaves"
                />
              )}
            </div>

            <div className="columns-1 gap-4 lg:columns-2 min-[1350px]:columns-3 [&_section]:mb-4 [&_section]:break-inside-avoid">
              <div className="contents">
                {d.beds && (
                  <Card
                    title="Beds & rooms"
                    accent="#10b981"
                    icon="lucide:bed-double"
                    className="lg:col-span-5"
                  >
                    <Donut
                      center={`${d.beds.occupancyPct}%`}
                      sub="occupied"
                      parts={[
                        { label: 'occupied', value: d.beds.occupied, color: C.success },
                        { label: 'reserved', value: d.beds.reserved, color: C.info },
                        { label: 'available', value: d.beds.available, color: '#a78bfa' },
                        { label: 'maintenance', value: d.beds.maintenance, color: C.danger },
                      ]}
                    />
                    <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(125px,1fr))] gap-2">
                      <MiniTile
                        label="rooms"
                        value={d.beds.rooms}
                        icon="lucide:door-open"
                        color="#0ea5e9"
                      />
                      <MiniTile
                        label="full"
                        value={d.beds.fullRooms}
                        icon="lucide:circle-check"
                        color="#10b981"
                      />
                      <MiniTile
                        label="empty"
                        value={d.beds.emptyRooms}
                        icon="lucide:circle-dashed"
                        color="#8b5cf6"
                      />
                    </div>
                    {d.beds.byRoomType.length > 0 && (
                      <div className="mt-3 border-t border-line pt-2">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted">
                          Occupied beds by room type
                        </p>
                        <HBars
                          rows={d.beds.byRoomType.map((r: any, i: number) => ({
                            label: r.name,
                            value: r.occupied,
                            color: ROOM_COLORS[i % ROOM_COLORS.length],
                          }))}
                        />
                      </div>
                    )}
                  </Card>
                )}
                {d.attendance && (
                  <Card
                    title="Attendance · last 7 days"
                    accent="#3b82f6"
                    icon="lucide:calendar-check"
                    className="lg:col-span-7"
                  >
                    <div className="mb-2 grid grid-cols-2 gap-2">
                      <MiniTile
                        label="present"
                        value={d.attendance.today.present}
                        icon="lucide:user-check"
                        color="#10b981"
                      />
                      <MiniTile
                        label="late"
                        value={d.attendance.today.late}
                        icon="lucide:clock-alert"
                        color="#f59e0b"
                      />
                      <MiniTile
                        label="absent"
                        value={d.attendance.today.absent}
                        icon="lucide:user-x"
                        color="#ef4444"
                      />
                      <MiniTile
                        label="on leave"
                        value={d.attendance.today.leave}
                        icon="lucide:plane"
                        color="#8b5cf6"
                      />
                    </div>
                    {d.attendance.series.every((s: any) => !s.marked) && (
                      <p className="mb-1 text-xs text-muted">
                        No attendance marked in the last 7 days.{' '}
                        <Link className="text-primary" to="/attendance">
                          Take roll call
                        </Link>
                      </p>
                    )}
                    <Lines
                      categories={d.attendance.series.map(
                        (s: any) => s.date.slice(8) + '/' + s.date.slice(5, 7),
                      )}
                      series={[
                        {
                          name: 'Present',
                          color: '#10b981',
                          data: d.attendance.series.map((s: any) => s.present + s.late),
                        },
                        {
                          name: 'Absent',
                          color: '#ef4444',
                          data: d.attendance.series.map((s: any) => s.absent),
                        },
                      ]}
                      height={200}
                    />
                    {d.absentees?.length > 0 && (
                      <div className="mt-2 border-t border-line pt-3">
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                          Most absences (7 days)
                        </p>
                        <ul>
                          {d.absentees.map((a: any) => (
                            <li
                              key={a.student_id}
                              className="flex items-center gap-2 border-b border-line py-1.5"
                            >
                              <Avatar name={a.name} />
                              <span className="min-w-0 flex-1 truncate">{a.name}</span>
                              <Badge tone={a.days >= 3 ? 'danger' : 'warning'}>{a.days}d</Badge>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </Card>
                )}
              </div>

              {(fi || d.paymentModes) && (
                <div className="contents">
                  {fi && (
                    <Card
                      title="Billed vs collected · last 6 months"
                      accent="#f59e0b"
                      icon="lucide:wallet"
                      className="lg:col-span-7"
                    >
                      <Combo
                        categories={fi.billedSeries.map((b: any) => b.label.split(' ')[0])}
                        columns={{
                          name: 'Billed',
                          color: '#f59e0b',
                          data: fi.billedSeries.map((b: any) => Number(b.amount)),
                        }}
                        line={{
                          name: 'Collected',
                          color: '#10b981',
                          data: fi.billedSeries.map((_: any, i: number) =>
                            Number(d.finance?.collectedSeries?.[i]?.amount || 0),
                          ),
                        }}
                        format={(n) => (n >= 1000 ? inrShort(n) : String(Math.round(n)))}
                      />
                      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(125px,1fr))] gap-2">
                        <MiniTile
                          label="billed this month"
                          value={inrShort(billedNow)}
                          icon="lucide:receipt"
                          color="#f59e0b"
                        />
                        <MiniTile
                          label="collected"
                          value={inrShort(collectedNow ?? 0)}
                          icon="lucide:hand-coins"
                          color="#10b981"
                        />
                        <MiniTile
                          label="collection rate"
                          value={rate == null ? '—' : `${rate}%`}
                          icon="lucide:percent"
                          color="#6366f1"
                        />
                      </div>
                    </Card>
                  )}
                  {fi && (
                    <Card
                      title="Dues ageing"
                      accent="#f97316"
                      icon="lucide:hourglass"
                      className="lg:col-span-5"
                    >
                      <HBars
                        rows={fi.ageing.map((a: any, i: number) => ({
                          label: a.label,
                          value: Number(a.amount),
                          color: AGE_COLORS[i % AGE_COLORS.length],
                        }))}
                        format={(n) => (n ? inrShort(n) : '₹0')}
                        height={190}
                      />
                      <p className="mt-1 text-xs text-muted">
                        {fi.ageing.reduce((a: number, x: any) => a + x.count, 0)} open invoices ·{' '}
                        {inr(fi.ageing.reduce((a: number, x: any) => a + Number(x.amount), 0))}
                      </p>
                    </Card>
                  )}
                </div>
              )}

              <div className="contents">
                {fi && (
                  <Card
                    title="Top defaulters"
                    accent="#e11d48"
                    icon="lucide:triangle-alert"
                    right={
                      <Link className="text-xs text-primary" to="/fees/invoices">
                        Invoices
                      </Link>
                    }
                  >
                    {fi.topDefaulters.length === 0 ? (
                      <p className="py-3 text-center text-muted">No overdue dues 🎉</p>
                    ) : (
                      <ul className="space-y-2">
                        {fi.topDefaulters.map((s: any, i: number) => (
                          <li
                            key={s.student_id}
                            className="flex items-center gap-3 rounded-lg p-2"
                            style={{ background: `rgba(225,29,72,${0.1 - i * 0.015})` }}
                          >
                            <Avatar name={s.name} color="#e11d48" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-heading">
                                {s.name}
                              </span>
                              <span className="text-xs text-muted">{s.admission_no}</span>
                            </span>
                            <b className="text-rose-600">{inr(s.amount)}</b>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                )}
                {d.paymentModes && (
                  <Card title="Collections by mode" accent="#8b5cf6" icon="lucide:credit-card">
                    {d.paymentModes.length === 0 ? (
                      <p className="py-3 text-center text-muted">No payments this month</p>
                    ) : (
                      <Polar
                        format={(n) => inr(n)}
                        parts={d.paymentModes.map((m: any, i: number) => ({
                          label: m.mode,
                          value: Number(m.amount),
                          color: MODE_COLORS[i % MODE_COLORS.length],
                        }))}
                      />
                    )}
                  </Card>
                )}
                {d.expenseCategories && (
                  <Card title="Expenses by category" accent="#06b6d4" icon="lucide:receipt-text">
                    {d.expenseCategories.length === 0 ? (
                      <p className="py-3 text-center text-muted">No approved expenses this month</p>
                    ) : (
                      <HBars
                        rows={d.expenseCategories.map((e: any, i: number) => ({
                          label: e.category,
                          value: Number(e.amount),
                          color: EXP_COLORS[i % EXP_COLORS.length],
                        }))}
                        format={(n) => inrShort(n)}
                      />
                    )}
                  </Card>
                )}
              </div>

              <div className="contents">
                {d.mess && (
                  <Card
                    title="Mess"
                    accent="#ec4899"
                    icon="lucide:utensils"
                    right={
                      <Link className="text-xs text-primary" to="/mess/attendance">
                        Meal roll
                      </Link>
                    }
                  >
                    {d.mess.today && (
                      <Radial
                        height={240}
                        center={String(d.mess.subscribers)}
                        sub="subscribers"
                        items={Object.entries(d.mess.today).map(([m, c], i) => ({
                          label: m,
                          pct: pctOf(c as number, d.mess.subscribers),
                          color: MEAL_COLORS[i % MEAL_COLORS.length],
                        }))}
                      />
                    )}
                    <p className="text-center text-xs text-muted">
                      Meals served today · {inr(d.mess.monthlyRevenue)} / month
                    </p>
                    {d.mess.byPlan.length > 0 && (
                      <div className="mt-3 border-t border-line pt-3">
                        <Ranked
                          color="#ec4899"
                          empty="No active subscriptions"
                          rows={d.mess.byPlan.map((p: any) => ({
                            label: p.name,
                            text: `${p.n} students`,
                            pct: pctOf(p.n, d.mess.subscribers),
                          }))}
                        />
                      </div>
                    )}
                  </Card>
                )}
                {d.movement && (
                  <Card
                    title="Check-ins & check-outs"
                    accent="#0ea5e9"
                    icon="lucide:arrow-left-right"
                  >
                    <Lines
                      categories={d.movement.map((m: any) => m.label.split(' ')[0])}
                      series={[
                        {
                          name: 'Check-ins',
                          color: '#0ea5e9',
                          data: d.movement.map((m: any) => m.check_ins),
                        },
                        {
                          name: 'Check-outs',
                          color: '#f97316',
                          data: d.movement.map((m: any) => m.check_outs),
                        },
                      ]}
                      height={210}
                    />
                    {d.upcoming?.length > 0 && (
                      <div className="mt-2 border-t border-line pt-3">
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                          Arriving soon
                        </p>
                        <ul className="space-y-1.5">
                          {d.upcoming.map((u: any) => (
                            <li key={u.id} className="flex items-center gap-2">
                              <Avatar name={u.full_name} color="#0ea5e9" />
                              <span className="min-w-0 flex-1 truncate">
                                {u.full_name}{' '}
                                <span className="text-xs text-muted">Room {u.room_no}</span>
                              </span>
                              <Badge tone="info">{dm(u.start_date)}</Badge>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </Card>
                )}
                {d.leaves && (
                  <Card
                    title="Leave"
                    accent="#f59e0b"
                    icon="lucide:plane-takeoff"
                    right={
                      <Link className="text-xs text-primary" to="/leaves">
                        View all
                      </Link>
                    }
                  >
                    <div className="mb-3 grid grid-cols-2 gap-2">
                      <MiniTile
                        label="awaiting approval"
                        value={d.leaves.pending}
                        icon="lucide:hourglass"
                        color="#f59e0b"
                        to="/leaves"
                      />
                      <MiniTile
                        label="on leave today"
                        value={d.leaves.onLeaveToday}
                        icon="lucide:plane"
                        color="#0ea5e9"
                      />
                    </div>
                    {d.leaves.upcoming.length === 0 ? (
                      <p className="py-3 text-center text-muted">No approved leaves coming up.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {d.leaves.upcoming.map((l: any) => (
                          <li key={l.id} className="flex items-center gap-2">
                            <Avatar name={l.student_name || 'S'} color="#f59e0b" />
                            <span className="min-w-0 flex-1 truncate">
                              {l.student_name || 'Student'}
                            </span>
                            <Badge tone="warning">
                              {dm(l.from_date)} – {dm(l.to_date)}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                )}
              </div>

              <Card
                title="Needs attention"
                accent="#ef4444"
                icon="lucide:bell-ring"
                className="mb-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {d.leaves && (
                    <MiniTile
                      label="Leave requests to decide"
                      value={d.leaves.pending}
                      icon="lucide:calendar-clock"
                      color="#f59e0b"
                      to="/leaves"
                    />
                  )}
                  {fin?.overdueCount != null && (
                    <MiniTile
                      label="Overdue invoices"
                      value={fin.overdueCount}
                      icon="lucide:file-warning"
                      color="#ef4444"
                      to="/fees/invoices"
                    />
                  )}
                  {d.expenses && (
                    <MiniTile
                      label="Expenses awaiting approval"
                      value={d.expenses.pending}
                      icon="lucide:receipt"
                      color="#8b5cf6"
                      to="/expenses"
                    />
                  )}
                  {d.visitors && (
                    <MiniTile
                      label="Visitors awaiting approval"
                      value={d.visitors.pending}
                      icon="lucide:users-round"
                      color="#06b6d4"
                      to="/visitors"
                    />
                  )}
                  {fin?.openFines != null && (
                    <MiniTile
                      label="Open fines"
                      value={fin.openFines}
                      icon="lucide:gavel"
                      color="#e11d48"
                    />
                  )}
                  {d.upcoming && (
                    <MiniTile
                      label="Arrivals reserved"
                      value={d.upcoming.length}
                      icon="lucide:log-in"
                      color="#10b981"
                    />
                  )}
                  {d.beds && (
                    <MiniTile
                      label="Beds under maintenance"
                      value={d.beds.maintenance}
                      icon="lucide:wrench"
                      color="#f97316"
                    />
                  )}
                </div>
              </Card>

              <OpsInsights d={d} flow />
            </div>

            <InsightsNote d={d} />
          </>
        )
      )}
    </>
  );
}
