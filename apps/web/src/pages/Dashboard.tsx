import { ReactNode, useCallback, useEffect } from 'react';
import { supportSession } from '../lib/support';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchDashboard } from '../slices/dashboard/thunk';
import { selectDashboard } from '../slices/dashboard/reducer';
import { useAuth } from '../lib/auth';
import { Icon } from '../components/ui/Icon';
import { Bars, Card, COLORS, Donut, Meter, pctTone } from '../components/ui/Charts';
import { Badge, ErrorState, PageHeader, Skeleton } from '../components/ui/Common';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(v));
const when = (d: string) =>
  new Date(d).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const day = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const C = COLORS;

function Kpi({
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
    <div className="card flex items-center gap-4 p-5 transition hover:shadow-card">
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded ${tone}`}>
        <Icon name={icon} size={24} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <p className="text-2xl font-semibold text-heading">{value}</p>
        {sub && <p className="truncate text-xs text-muted">{sub}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}
const pretty = (a: string) => a.replace(/[._]/g, ' ');

const QUICK = [
  { to: '/students', label: 'Add student', icon: 'users', perm: 'student.add' },
  { to: '/allocations', label: 'Allocate bed', icon: 'bed', perm: 'allocation.allocate_bed' },
  { to: '/deposits', label: 'Collect deposit', icon: 'wallet', perm: 'deposit.add' },
  { to: '/admissions', label: 'Admissions', icon: 'id-card', perm: 'student_admission.view' },
  { to: '/rooms', label: 'Rooms & beds', icon: 'door', perm: 'room.view' },
  { to: '/subscription', label: 'Subscription', icon: 'credit-card', perm: 'subscription.view' },
];

export default function Dashboard() {
  const { me, can, organizations, activeOrganizationId } = useAuth();
  const org = organizations.find((o) => o.organizationId === activeOrganizationId);
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectDashboard);
  const load = useCallback(() => void dispatch(fetchDashboard()), [dispatch]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  const d = q.data;
  const [params] = useSearchParams();
  // An organization with a single hostel opens straight on that hostel's dashboard (?all=1 shows the organization view).
  if (d?.beds?.hostels?.length === 1 && !params.get('all'))
    return <Navigate to={`/hostel-dashboard/${d.beds.hostels[0].id}`} replace />;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const quick = QUICK.filter((x) => can(x.perm));
  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          <button className="btn-light btn-sm" onClick={load} disabled={q.status === 'loading'}>
            {q.status === 'loading' ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />
      <div className="card mb-4 flex flex-wrap items-center gap-4 bg-gradient-to-r from-primary/10 to-transparent p-5">
        <div className="grid h-12 w-12 place-items-center rounded bg-primary text-white">
          <Icon name="home" size={24} />
        </div>
        <div className="min-w-0 flex-1">
          <h5 className="text-base">{greet}</h5>
          <p className="text-muted">
            {org?.name}{' '}
            {supportSession.get() ? '· System Admin' : me?.isOwner ? '· Organization Owner' : ''}
          </p>
        </div>
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((x) => (
              <Link
                key={x.to}
                to={x.to}
                className="btn-light btn-sm inline-flex items-center gap-1"
              >
                <Icon name={x.icon} size={14} />
                {x.label}
              </Link>
            ))}
          </div>
        )}
      </div>
      {q.status === 'idle' || (q.status === 'loading' && !d) ? (
        <Skeleton rows={8} />
      ) : q.status === 'error' ? (
        <ErrorState error={q.error} retry={load} />
      ) : (
        d && (
          <>
            <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {d.beds && (
                <Kpi
                  label="Occupancy"
                  value={`${d.beds.occupancyPct}%`}
                  sub={`${d.beds.occupied + d.beds.reserved} of ${d.beds.total - d.beds.maintenance} usable beds`}
                  icon="bed"
                  tone="bg-primary/10 text-primary"
                  to="/allocations"
                />
              )}
              {d.beds && (
                <Kpi
                  label="Free beds"
                  value={d.beds.available}
                  sub={
                    d.beds.maintenance
                      ? `${d.beds.maintenance} under maintenance`
                      : 'Ready to allocate'
                  }
                  icon="door"
                  tone="bg-success/10 text-success"
                  to="/rooms"
                />
              )}
              {d.students && (
                <Kpi
                  label="Students"
                  value={d.students.total}
                  sub={`${d.students.newThisMonth} new this month · ${d.students.withoutBed} without a bed`}
                  icon="users"
                  tone="bg-info/10 text-info"
                  to="/students"
                />
              )}
              {d.deposits && (
                <Kpi
                  label="Deposits held"
                  value={inr(d.deposits.held)}
                  sub={`${inr(d.deposits.collectedThisMonth)} collected this month`}
                  icon="wallet"
                  tone="bg-warning/10 text-warning"
                  to="/deposits"
                />
              )}
            </div>
            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.beds && (
                <Card title="Bed status" className="xl:col-span-1">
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
                </Card>
              )}
              {d.movement && (
                <Card title="Check-ins & check-outs · last 6 months" className="xl:col-span-2">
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
            </div>
            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.beds && (
                <Card title="Occupancy by hostel" className="xl:col-span-2">
                  {d.beds.hostels.length === 0 ? (
                    <p className="text-muted">
                      No hostels yet.{' '}
                      <Link className="text-primary" to="/hostels">
                        Create one
                      </Link>{' '}
                      to see occupancy here.
                    </p>
                  ) : (
                    <ul className="space-y-4">
                      {d.beds.hostels.map((h: any) => {
                        const usable = h.total - h.maintenance;
                        const p = usable ? ((h.occupied + h.reserved) / usable) * 100 : 0;
                        return (
                          <li key={h.id}>
                            <div className="mb-1 flex items-center justify-between">
                              <span className="font-medium text-heading">
                                <Link
                                  className="hover:text-primary"
                                  to={`/hostel-dashboard/${h.id}`}
                                >
                                  {h.name}
                                </Link>{' '}
                                <Badge tone="muted">{h.type}</Badge>
                              </span>
                              <span className="text-xs text-muted">
                                {h.occupied + h.reserved}/{usable} beds · {Math.round(p)}%
                              </span>
                            </div>
                            <Meter pct={p} color={pctTone(p)} />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              )}
              {d.students && (
                <Card title="Students">
                  <Donut
                    center={String(d.students.total)}
                    sub="total"
                    parts={[
                      ...d.students.byStatus.map((s: any, i: number) => ({
                        label: s.status,
                        value: s.n,
                        color:
                          [C.success, C.warning, C.danger, C.info][
                            ['active', 'inactive', 'blocked', 'alumni'].indexOf(s.status)
                          ] ?? C.muted,
                      })),
                    ]}
                  />
                  {d.students.activeByGender.length > 0 && (
                    <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
                      Active:{' '}
                      {d.students.activeByGender.map((g: any) => `${g.n} ${g.gender}`).join(' · ')}
                    </p>
                  )}
                </Card>
              )}
            </div>
            <div className="mb-4 grid gap-4 xl:grid-cols-3">
              {d.subscription && (
                <Card
                  title="Subscription"
                  right={
                    <Badge
                      tone={
                        d.subscription.status === 'active'
                          ? 'success'
                          : d.subscription.status === 'trialing'
                            ? 'info'
                            : 'warning'
                      }
                    >
                      {d.subscription.status}
                    </Badge>
                  }
                >
                  <p className="mb-3 text-heading">
                    <b>{d.subscription.plan?.name ?? '—'}</b>{' '}
                    <span className="text-xs text-muted">
                      {d.subscription.currentPeriodEnd
                        ? `renews ${day(d.subscription.currentPeriodEnd)}`
                        : d.subscription.trialEndsAt
                          ? `trial ends ${day(d.subscription.trialEndsAt)}`
                          : ''}
                    </span>
                  </p>
                  <ul className="space-y-3">
                    {Object.entries(d.subscription.usage || {})
                      .filter(([, u]: any) => u.limit != null && u.used != null)
                      .map(([key, u]: any) => {
                        const p = u.limit ? (u.used / u.limit) * 100 : 0;
                        return (
                          <li key={key}>
                            <div className="mb-1 flex justify-between text-xs">
                              <span className="capitalize">{pretty(key.replace('max_', ''))}</span>
                              <span className="text-muted">
                                {u.used} / {u.limit}
                              </span>
                            </div>
                            <Meter pct={p} color={pctTone(p)} />
                          </li>
                        );
                      })}
                  </ul>
                  {d.subscription.openInvoices > 0 && (
                    <Link
                      to="/subscription"
                      className="mt-3 block rounded bg-warning/15 p-2 text-xs"
                    >
                      {d.subscription.openInvoices} unpaid invoice(s) — view
                    </Link>
                  )}
                </Card>
              )}
              {d.upcoming && (
                <Card
                  title="Upcoming arrivals"
                  right={
                    <Link className="text-xs text-primary" to="/allocations?status=reserved">
                      View all
                    </Link>
                  }
                >
                  {d.upcoming.length === 0 ? (
                    <p className="text-muted">No reservations pending.</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {d.upcoming.map((u: any) => (
                        <li key={u.id} className="flex items-center justify-between py-2">
                          <span>
                            <b className="text-heading">{u.full_name}</b>
                            <br />
                            <span className="text-xs text-muted">
                              {u.hostel_name} · Room {u.room_no}
                            </span>
                          </span>
                          <Badge tone="info">{day(u.start_date)}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}
              {(d.admissions || d.pendingDocuments != null) && (
                <Card title="Needs attention">
                  <ul className="space-y-3">
                    {d.admissions &&
                      ['submitted', 'approved'].map((s) => {
                        const n = d.admissions.find((x: any) => x.status === s)?.n ?? 0;
                        return (
                          <li key={s} className="flex items-center justify-between">
                            <span>
                              Admissions {s === 'submitted' ? 'awaiting review' : 'ready to admit'}
                            </span>
                            <Link to="/admissions">
                              <Badge tone={n ? 'warning' : 'muted'}>{n}</Badge>
                            </Link>
                          </li>
                        );
                      })}
                    {d.pendingDocuments != null && (
                      <li className="flex items-center justify-between">
                        <span>Documents to verify</span>
                        <Badge tone={d.pendingDocuments ? 'warning' : 'muted'}>
                          {d.pendingDocuments}
                        </Badge>
                      </li>
                    )}
                    {d.students && (
                      <li className="flex items-center justify-between">
                        <span>Active students without a bed</span>
                        <Link to="/students">
                          <Badge tone={d.students.withoutBed ? 'warning' : 'muted'}>
                            {d.students.withoutBed}
                          </Badge>
                        </Link>
                      </li>
                    )}
                  </ul>
                </Card>
              )}
            </div>
            {d.activity && (
              <Card title="Recent activity">
                <ul className="divide-y divide-line">
                  {d.activity.length === 0 ? (
                    <li className="py-2 text-muted">Nothing yet.</li>
                  ) : (
                    d.activity.map((a: any) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0 truncate">
                          <b className="text-heading">{a.actor_name || 'System'}</b>{' '}
                          <span className="capitalize text-muted">{pretty(a.action)}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">{when(a.created_at)}</span>
                      </li>
                    ))
                  )}
                </ul>
              </Card>
            )}
            {!d.beds && !d.students && !d.deposits && !d.subscription && (
              <div className="card p-6 text-muted">
                Your role has no dashboard widgets yet. Pick a module from the menu.
              </div>
            )}
          </>
        )
      )}
    </>
  );
}
