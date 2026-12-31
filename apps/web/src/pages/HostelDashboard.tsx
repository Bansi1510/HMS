import { ReactNode, useCallback, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchHostelDashboard } from '../slices/hostelDashboard/thunk';
import { selectHostelDashboard } from '../slices/hostelDashboard/reducer';
import { supportSession } from '../lib/support';
import { Icon } from '../components/ui/Icon';
import { Bars, Card, COLORS, Donut, Meter, pctTone } from '../components/ui/Charts';
import { Badge, ErrorState, PageHeader, Skeleton } from '../components/ui/Common';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(v));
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

/** One hostel at a glance. Sections appear according to the viewer's rights for this hostel. */
export default function HostelDashboard() {
  const { id } = useParams();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectHostelDashboard);
  const load = useCallback(() => {
    if (id) void dispatch(fetchHostelDashboard(id));
  }, [dispatch, id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  const d = q.data;
  const sup = supportSession.get();
  return (
    <>
      <PageHeader
        title={d ? d.hostel.name : 'Hostel dashboard'}
        actions={
          <div className="flex gap-2">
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
              {d.finance?.outstanding != null && (
                <Tile
                  label="Fees outstanding"
                  value={inr(d.finance.outstanding)}
                  sub={`${d.finance.overdueCount} overdue · ${inr(d.finance.overdueAmount)}`}
                  icon="wallet"
                  tone={G.orange}
                  to="/fees/invoices"
                />
              )}
            </div>

            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.beds && (
                <Card title="Bed status" accent="#10b981">
                  <Donut
                    center={`${d.beds.occupancyPct}%`}
                    sub="occupied"
                    parts={[
                      { label: 'occupied', value: d.beds.occupied, color: C.success },
                      { label: 'reserved', value: d.beds.reserved, color: C.info },
                      { label: 'available', value: d.beds.available, color: C.muted },
                      { label: 'maintenance', value: d.beds.maintenance, color: C.danger },
                    ]}
                  />
                  <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
                    {d.beds.rooms} rooms · {d.beds.fullRooms} full · {d.beds.emptyRooms} empty
                  </p>
                </Card>
              )}
              {d.attendance && (
                <Card title="Attendance · last 7 days" accent="#3b82f6" className="xl:col-span-2">
                  {d.attendance.series.every((s: any) => !s.marked) && (
                    <p className="mb-2 text-xs text-muted">
                      No attendance marked in the last 7 days.{' '}
                      <Link className="text-primary" to="/attendance">
                        Take roll call
                      </Link>
                    </p>
                  )}
                  <Bars
                    series={['Present', 'Absent']}
                    data={d.attendance.series.map((s: any) => ({
                      label: s.date.slice(8) + '/' + s.date.slice(5, 7),
                      a: s.present + s.late,
                      b: s.absent,
                    }))}
                  />
                  <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
                    Today: {d.attendance.today.present} present · {d.attendance.today.late} late ·{' '}
                    {d.attendance.today.absent} absent · {d.attendance.today.leave} on leave
                  </p>
                </Card>
              )}
            </div>

            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.beds && d.beds.byRoomType.length > 0 && (
                <Card title="Occupancy by room type" accent="#8b5cf6">
                  <ul className="space-y-4">
                    {d.beds.byRoomType.map((r: any) => {
                      const p = r.beds ? (r.occupied / r.beds) * 100 : 0;
                      return (
                        <li key={r.name}>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="font-medium text-heading">{r.name}</span>
                            <span className="text-xs text-muted">
                              {r.occupied}/{r.beds} beds · {r.rooms} rooms
                            </span>
                          </div>
                          <Meter pct={p} color={pctTone(p)} />
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}
              {d.finance?.collectedSeries && (
                <Card
                  title="Fees collected · last 6 months"
                  accent="#f59e0b"
                  className="xl:col-span-2"
                >
                  <Bars
                    series={['Collected']}
                    data={d.finance.collectedSeries.map((s: any) => ({
                      label: s.label,
                      a: Number(s.amount),
                    }))}
                  />
                  <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
                    This month: <b className="text-heading">{inr(d.finance.collectedThisMonth)}</b>
                    {d.finance.openFines != null && ` · ${d.finance.openFines} open fine(s)`}
                  </p>
                </Card>
              )}
            </div>

            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.movement && (
                <Card title="Check-ins & check-outs · last 6 months" accent="#06b6d4">
                  <Bars
                    series={['Check-ins', 'Check-outs']}
                    data={d.movement.map((m: any) => ({
                      label: m.label,
                      a: m.check_ins,
                      b: m.check_outs,
                    }))}
                  />
                </Card>
              )}
              {d.leaves && (
                <Card
                  title="Leave"
                  accent="#ec4899"
                  right={
                    <Link className="text-xs text-primary" to="/leaves">
                      View all
                    </Link>
                  }
                >
                  <div className="mb-3 flex gap-6">
                    <div>
                      <p className="text-2xl font-semibold text-amber-500">{d.leaves.pending}</p>
                      <p className="text-xs text-muted">awaiting approval</p>
                    </div>
                    <div>
                      <p className="text-2xl font-semibold text-sky-500">{d.leaves.onLeaveToday}</p>
                      <p className="text-xs text-muted">on leave today</p>
                    </div>
                  </div>
                  {d.leaves.upcoming.length === 0 ? (
                    <p className="text-muted">No approved leaves coming up.</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {d.leaves.upcoming.map((l: any) => (
                        <li key={l.id} className="flex items-center justify-between py-2">
                          <span className="truncate">{l.student_name || 'Student'}</span>
                          <Badge tone="info">
                            {dm(l.from_date)} – {dm(l.to_date)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}
              <Card title="Needs attention" accent="#ef4444">
                <ul className="space-y-3">
                  {d.leaves && (
                    <li className="flex items-center justify-between">
                      <span>Leave requests to decide</span>
                      <Link to="/leaves">
                        <Badge tone={d.leaves.pending ? 'warning' : 'muted'}>
                          {d.leaves.pending}
                        </Badge>
                      </Link>
                    </li>
                  )}
                  {d.finance?.overdueCount != null && (
                    <li className="flex items-center justify-between">
                      <span>Overdue invoices</span>
                      <Link to="/fees/invoices">
                        <Badge tone={d.finance.overdueCount ? 'danger' : 'muted'}>
                          {d.finance.overdueCount}
                        </Badge>
                      </Link>
                    </li>
                  )}
                  {d.expenses && (
                    <li className="flex items-center justify-between">
                      <span>Expenses awaiting approval</span>
                      <Link to="/expenses">
                        <Badge tone={d.expenses.pending ? 'warning' : 'muted'}>
                          {d.expenses.pending}
                        </Badge>
                      </Link>
                    </li>
                  )}
                  {d.expenses && (
                    <li className="flex items-center justify-between">
                      <span>Expenses approved this month</span>
                      <b className="text-heading">{inr(d.expenses.approvedThisMonth)}</b>
                    </li>
                  )}
                  {d.upcoming && (
                    <li className="flex items-center justify-between">
                      <span>Arrivals reserved</span>
                      <Badge tone={d.upcoming.length ? 'info' : 'muted'}>{d.upcoming.length}</Badge>
                    </li>
                  )}
                </ul>
              </Card>
            </div>
            {!d.beds && !d.students && !d.attendance && !d.finance && (
              <div className="card p-6 text-muted">
                Your role has no widgets for this hostel yet. Pick a module from the menu.
              </div>
            )}
          </>
        )
      )}
    </>
  );
}
