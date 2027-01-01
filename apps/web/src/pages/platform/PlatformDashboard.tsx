import { useEffect } from 'react';
import { Grid } from '../../components/ui/Grid';
import { Link } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchPlatformDashboard } from '../../slices/platformDashboard/thunk';
import { selectPlatformDashboard } from '../../slices/platformDashboard/reducer';
import { fetchPlatformTopHostels } from '../../slices/platformHostel/thunk';
import { selectPlatformTopHostels } from '../../slices/platformHostel/reducer';
import { asQuery } from '../../service/platformQuery';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { EnterOrganization } from './EnterOrganization';
import { Bars, Card, COLORS, Donut, Kpi, Meter, Trend, pctTone } from '../../components/ui/Charts';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(v));
const day = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const daysLeft = (d: string) =>
  Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000));
const PLAN = [COLORS.primary, COLORS.success, COLORS.info, COLORS.warning, COLORS.danger];

function RegisteredHostels() {
  const dispatch = useAppDispatch();
  const load = () => void dispatch(fetchPlatformTopHostels({ limit: 8 }));
  useEffect(load, [dispatch]);
  const q = asQuery(useAppSelector(selectPlatformTopHostels), load);
  return (
    <Card
      title="Registered hostels"
      className="mb-4"
      right={
        <Link className="text-xs text-primary" to="/platform/hostels">
          View all{q.data ? ` (${q.data.meta.total})` : ''}
        </Link>
      }
    >
      {q.isLoading ? (
        <Skeleton rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : !q.data.rows.length ? (
        <p className="text-muted">No hostels registered yet.</p>
      ) : (
        <Grid
          label="Registered hostels"
          rows={q.data.rows}
          columns={[
            {
              key: '_actions',
              title: 'Actions',
              sortable: false,
              fixed: 'right',
              width: 110,
              render: (h: any) =>
                h.organization_status === 'active' ? (
                  <div className="flex gap-1">
                    <EnterOrganization id={h.organization_id} name={h.organization_name} />
                  </div>
                ) : null,
            },
            {
              key: 'name',
              title: 'Hostel',
              minWidth: 160,
              render: (h: any) => (
                <>
                  <b className="text-heading">{h.name}</b>
                  <div className="text-xs text-muted">{h.code}</div>
                </>
              ),
            },
            { key: 'organization_name', title: 'Organization', minWidth: 160 },
            {
              key: 'type',
              title: 'Type',
              render: (h: any) => <Badge tone="muted">{h.type}</Badge>,
            },
            {
              key: 'total_beds',
              title: 'Beds',
              align: 'right',
              dataType: 'number',
            },
            {
              key: 'occupied',
              title: 'Occupancy',
              minWidth: 150,
              render: (h: any) => {
                const usable = h.total_beds - h.maintenance;
                const p = usable ? Math.round(((h.occupied + h.reserved) / usable) * 100) : 0;
                return (
                  <div className="flex items-center gap-2">
                    <div className="w-24">
                      <Meter pct={p} color={pctTone(p)} />
                    </div>
                    <span className="text-xs text-muted">{p}%</span>
                  </div>
                );
              },
            },
          ]}
        />
      )}
    </Card>
  );
}

export default function PlatformDashboard() {
  const dispatch = useAppDispatch();
  const load = () => void dispatch(fetchPlatformDashboard());
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [dispatch]);
  const q = asQuery(useAppSelector(selectPlatformDashboard), load, true);
  if (q.isLoading) return <Skeleton rows={8} />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const d = q.data;
  const o = d.organizations;
  const i = d.infra;
  const sub = d.subscriptions;
  const usable = i.beds - i.maintenance;
  const occ = usable ? Math.round(((i.occupied + i.reserved) / usable) * 1000) / 10 : 0;
  const attention = [
    {
      n: d.pendingManualPayments,
      t: 'manual payments awaiting approval',
      to: '/platform/billing',
      tone: 'warning',
    },
    { n: sub.past_due, t: 'organizations past due', to: '/platform/billing', tone: 'danger' },
    {
      n: o.pending,
      t: 'organizations pending activation',
      to: '/platform/organizations',
      tone: 'warning',
    },
    {
      n: d.orgsWithoutHostel,
      t: 'active organizations with no hostel yet',
      to: '/platform/hostels',
      tone: 'info',
    },
  ];
  return (
    <>
      <PageHeader
        title="Platform Dashboard"
        actions={
          <button
            className="btn-light btn-sm"
            onClick={() => void q.refetch()}
            disabled={q.isFetching}
          >
            {q.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Organizations"
          value={o.total}
          sub={`${o.active} active · ${o.new_30d} new in 30 days`}
          icon={<Icon name="building" size={24} />}
          tone="bg-primary/10 text-primary"
        />
        <Kpi
          label="Revenue (this month)"
          value={inr(d.revenue.this_month)}
          sub={`${inr(d.revenue.total)} all-time`}
          icon={<Icon name="wallet" size={24} />}
          tone="bg-success/10 text-success"
        />
        <Kpi
          label="Hostels · beds"
          value={`${i.hostels} · ${i.beds}`}
          sub={`${occ}% occupied across the platform`}
          icon={<Icon name="bed" size={24} />}
          tone="bg-info/10 text-info"
        />
        <Kpi
          label="Active students"
          value={i.students}
          sub={`${d.users} users · ${d.branches} branches`}
          icon={<Icon name="users" size={24} />}
          tone="bg-warning/10 text-warning"
        />
      </div>
      <Card title="Needs attention" className="mb-4">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {attention.map((a) => (
            <li key={a.t}>
              <Link
                to={a.to}
                className="flex items-center gap-3 rounded border border-line p-3 hover:bg-page"
              >
                <Badge tone={a.n ? (a.tone as any) : 'muted'}>{a.n}</Badge>
                <span className="text-sm">{a.t}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <RegisteredHostels />
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card title="Revenue · last 6 months">
          <Trend
            color={COLORS.success}
            data={d.revenueTrend.map((r: any) => ({ label: r.label, v: Number(r.amount) }))}
            format={inr}
          />
        </Card>
        <Card title="New organizations · last 6 months">
          <Bars
            series={['Registrations']}
            data={d.signups.map((s: any) => ({ label: s.label, a: s.n }))}
          />
        </Card>
        <Card title="Subscription health">
          <Donut
            center={String(sub.total)}
            sub="subscriptions"
            parts={[
              { label: 'active', value: sub.active, color: COLORS.success },
              { label: 'trialing', value: sub.trialing, color: COLORS.info },
              { label: 'past due', value: sub.past_due, color: COLORS.warning },
              { label: 'lapsed', value: sub.lapsed, color: COLORS.danger },
            ]}
          />
        </Card>
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card title="Beds across the platform">
          <Donut
            center={`${occ}%`}
            sub="occupied"
            parts={[
              { label: 'occupied', value: i.occupied, color: COLORS.success },
              { label: 'reserved', value: i.reserved, color: COLORS.info },
              { label: 'available', value: i.available, color: COLORS.muted },
              { label: 'maintenance', value: i.maintenance, color: COLORS.danger },
            ]}
          />
        </Card>
        <Card title="Plan mix">
          {d.planMix.length === 0 ? (
            <p className="text-muted">No subscriptions yet.</p>
          ) : (
            <Donut
              center={String(d.planMix.reduce((a: number, p: any) => a + p.n, 0))}
              sub="organizations"
              parts={d.planMix.map((p: any, k: number) => ({
                label: p.name,
                value: p.n,
                color: PLAN[k % PLAN.length],
              }))}
            />
          )}
        </Card>
        <Card
          title="Largest organizations"
          right={
            <Link className="text-xs text-primary" to="/platform/hostels">
              All hostels
            </Link>
          }
        >
          {d.topOrgs.length === 0 ? (
            <p className="text-muted">No organizations yet.</p>
          ) : (
            <ul className="space-y-4">
              {d.topOrgs.map((t: any) => {
                const p = t.beds ? (t.used / t.beds) * 100 : 0;
                return (
                  <li key={t.id}>
                    <div className="mb-1 flex justify-between">
                      <span className="font-medium text-heading">{t.name}</span>
                      <span className="text-xs text-muted">
                        {t.hostels} hostels · {t.beds} beds
                      </span>
                    </div>
                    <Meter pct={p} color={pctTone(p)} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card title="Renewals & trials ending in 14 days">
          {d.dueSoon.length === 0 ? (
            <p className="text-muted">Nothing due soon.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.dueSoon.map((r: any) => (
                <li key={r.id} className="flex items-center justify-between py-2">
                  <span>
                    <b className="text-heading">{r.name}</b>
                    <br />
                    <span className="text-xs text-muted">
                      {r.plan} · {r.status === 'trialing' ? 'trial ends' : 'renews'}{' '}
                      {day(r.ends_at)}
                    </span>
                  </span>
                  <Badge tone={daysLeft(r.ends_at) <= 3 ? 'danger' : 'warning'}>
                    {daysLeft(r.ends_at)}d
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Past due (in grace period)">
          {d.pastDue.length === 0 ? (
            <p className="text-muted">No overdue organizations.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.pastDue.map((r: any) => (
                <li key={r.id} className="flex items-center justify-between py-2">
                  <span>
                    <b className="text-heading">{r.name}</b>
                    <br />
                    <span className="text-xs text-muted">{r.plan}</span>
                  </span>
                  <Badge tone="danger">
                    {r.grace_ends_at ? `grace ends ${day(r.grace_ends_at)}` : 'past due'}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent registrations">
          <ul className="divide-y divide-line">
            {d.recentOrganizations.map((r: any) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span>
                  <b className="text-heading">{r.name}</b>
                  <br />
                  <span className="text-xs text-muted">
                    {r.members} members · {day(r.created_at)}
                  </span>
                </span>
                <Badge tone={r.status === 'active' ? 'success' : 'warning'}>{r.status}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card
        title="Recent payments"
        right={
          <Link className="text-xs text-primary" to="/platform/billing">
            Billing
          </Link>
        }
      >
        {d.recentTransactions.length === 0 ? (
          <p className="text-muted">No payments yet.</p>
        ) : (
          <Grid
            label="Recent payments"
            rows={d.recentTransactions}
            columns={[
              {
                key: 'organization_name',
                title: 'Organization',
                render: (t: any) => (
                  <span className="font-medium text-heading">{t.organization_name}</span>
                ),
              },
              {
                key: 'method',
                title: 'Method',
                render: (t: any) => <span className="capitalize">{t.method}</span>,
              },
              {
                key: 'amount',
                title: 'Amount',
                align: 'right',
                dataType: 'number',
                render: (t: any) => inr(t.amount),
              },
              { key: 'paid_at', title: 'Paid', render: (t: any) => day(t.paid_at) },
            ]}
          />
        )}
      </Card>
    </>
  );
}
