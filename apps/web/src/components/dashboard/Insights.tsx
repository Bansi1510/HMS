import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, COLORS, Donut, Gauge, HBars, Meter, Polar, Tile } from '../ui/Charts';
import { Badge } from '../ui/Common';
import Select from '../ui/Select';
import type { DashboardRange } from '../../service/dashboard.service';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(v));
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);

/** Which insight blocks a response carries -> the dashboard.view_* right that produced it. */
const INSIGHTS: [string, string[]][] = [
  ['Occupancy', ['beds']],
  ['Students', ['students']],
  ['Attendance', ['attendance', 'absentees']],
  ['Leave', ['leaves']],
  ['Finance', ['finance', 'financeInsights', 'deposits']],
  ['Mess', ['mess']],
  ['Visitors', ['visitors']],
  ['Staff', ['staff']],
  ['Maintenance', ['maintenance']],
  ['Inventory', ['inventory']],
  ['Subscription', ['subscription']],
  ['Activity', ['activity']],
];
export const visibleInsights = (d: any) =>
  INSIGHTS.filter(([, keys]) => keys.some((k) => d && d[k] != null)).map(([n]) => n);

export function RangeSelect({
  value,
  onChange,
}: {
  value: DashboardRange;
  onChange: (r: DashboardRange) => void;
}) {
  return (
    <Select
      aria-label="Date range"
      className="w-40"
      value={value}
      onChange={(e) => onChange(e.target.value as DashboardRange)}
    >
      <option value="month">This month</option>
      <option value="30d">Last 30 days</option>
      <option value="year">This year</option>
    </Select>
  );
}

/** Tells the viewer which insights their role includes, or that none are granted. */
export function InsightsNote({ d }: { d: any }) {
  const seen = visibleInsights(d);
  if (!d) return null;
  if (!seen.length)
    return (
      <div className="card p-8 text-center">
        <p className="text-base font-semibold text-heading">
          No dashboard insights are enabled for your role
        </p>
        <p className="mt-1 text-muted">
          Ask an administrator to grant the “View … insight” rights under Dashboard in Assign
          Rights.
        </p>
      </div>
    );
  return (
    <p className="mb-4 text-xs text-muted">
      Insights you can see: <span className="text-heading">{seen.join(' · ')}</span>
    </p>
  );
}

const Row = ({
  label,
  value,
  to,
  tone,
}: {
  label: string;
  value: ReactNode;
  to?: string;
  tone?: string;
}) => {
  const b = <Badge tone={(tone as any) || 'muted'}>{value}</Badge>;
  return (
    <li className="flex items-center justify-between py-1.5">
      <span>{label}</span>
      {to ? <Link to={to}>{b}</Link> : b}
    </li>
  );
};

/** Staff, maintenance and inventory blocks: each renders only when the API returned it. */
export function OpsInsights({ d, flow = false }: { d: any; flow?: boolean }) {
  if (!d || (!d.staff && !d.maintenance && !d.inventory)) return null;
  const s = d.staff;
  const m = d.maintenance;
  const v = d.inventory;
  const PRI: Record<string, string> = {
    urgent: '#ef4444',
    high: '#f97316',
    medium: '#f59e0b',
    low: '#10b981',
  };
  return (
    <div className={flow ? 'contents' : 'mb-4 grid gap-4 lg:grid-cols-3'}>
      {s && (
        <Card title="Staff & payroll" accent="#0ea5e9" icon="lucide:briefcase-business">
          <Gauge
            pct={pct(s.today.present, s.active)}
            label={`${s.today.present} of ${s.active} present`}
            color="#0ea5e9"
          />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(125px,1fr))] gap-2">
            <Tile
              label="active staff"
              value={s.active}
              icon="lucide:users"
              color="#0ea5e9"
              to="/staff"
            />
            <Tile
              label="marked today"
              value={s.today.marked}
              icon="lucide:clipboard-check"
              color="#10b981"
            />
            <Tile
              label="present"
              value={s.today.present}
              icon="lucide:user-check"
              color="#6366f1"
            />
          </div>
          <div className="mt-3 border-t border-line pt-3" hidden={!Number(s.payroll.total)}>
            <p className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted">
              <span>Payroll {s.payroll.period}</span>
              <Link className="text-primary normal-case" to="/staff/salary">
                Open
              </Link>
            </p>
            <HBars
              rows={[
                { label: 'Total', value: Number(s.payroll.total), color: '#6366f1' },
                { label: 'Paid', value: Number(s.payroll.paid), color: '#10b981' },
                { label: 'Pending', value: Number(s.payroll.pending), color: '#f59e0b' },
              ]}
              format={(n) => inr(n)}
              height={150}
            />
          </div>
        </Card>
      )}
      {m && (
        <Card title="Complaints & maintenance" accent="#f59e0b" icon="lucide:wrench">
          <div className="grid grid-cols-2 gap-2">
            <Tile
              label="open complaints"
              value={m.complaints.open}
              icon="lucide:message-square-warning"
              color="#f59e0b"
              to="/complaints"
            />
            <Tile
              label="in progress"
              value={m.complaints.in_progress}
              icon="lucide:loader"
              color="#0ea5e9"
              to="/complaints"
            />
            <Tile
              label="work orders to approve"
              value={m.workOrders.requested}
              icon="lucide:clipboard-list"
              color="#8b5cf6"
              to="/maintenance"
            />
            <Tile
              label="overdue work orders"
              value={m.workOrders.overdue}
              icon="lucide:alarm-clock"
              color="#ef4444"
              to="/maintenance"
            />
          </div>
          {m.complaints.openByPriority.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Open complaints by priority
              </p>
              <Polar
                height={190}
                parts={m.complaints.openByPriority.map((p: any) => ({
                  label: p.priority,
                  value: Number(p.n),
                  color: PRI[p.priority] || '#8b5cf6',
                }))}
              />
            </div>
          )}
          <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-muted">
            In progress:{' '}
            <b className="text-heading">{m.workOrders.in_progress + m.workOrders.approved}</b> work
            orders · estimated cost pending{' '}
            <b className="text-heading">{inr(m.workOrders.pendingCost)}</b>
          </p>
        </Card>
      )}
      {v && (
        <Card title="Inventory & assets" accent="#8b5cf6" icon="lucide:package">
          <div className="grid grid-cols-2 gap-2">
            <Tile
              label="items"
              value={v.items}
              icon="lucide:boxes"
              color="#8b5cf6"
              to="/inventory"
            />
            <Tile
              label="low on stock"
              value={v.lowStockCount}
              icon="lucide:package-minus"
              color={v.lowStockCount ? '#ef4444' : '#10b981'}
            />
          </div>
          {v.lowStock.length === 0 ? (
            <p className="mt-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-muted">
              Everything is above its minimum level
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {v.lowStock.map((i: any) => {
                const p = pct(Number(i.current), Number(i.min));
                return (
                  <li key={i.id}>
                    <div className="mb-1 flex items-center justify-between">
                      <Link className="font-medium text-heading" to="/inventory">
                        {i.name}
                      </Link>
                      <span className="text-xs text-rose-500">
                        {Number(i.current)} / {Number(i.min)} {i.unit}
                      </span>
                    </div>
                    <Meter pct={p} color="#ef4444" />
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-3 border-t border-line pt-3">
            <Donut
              center={String(Object.values(v.assets).reduce((a: number, b: any) => a + b, 0))}
              sub="assets"
              parts={[
                { label: 'In use', value: v.assets.in_use, color: COLORS.success },
                { label: 'In store', value: v.assets.in_store, color: COLORS.info },
                { label: 'Under repair', value: v.assets.under_repair, color: COLORS.warning },
                { label: 'Disposed', value: v.assets.disposed, color: '#a78bfa' },
              ]}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

const MODES = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'];
/** Organization-wide finance, mess and visitor aggregates (only the blocks the API returned). */
export function OrgInsights({ d }: { d: any }) {
  const fi = d?.financeInsights;
  if (!fi && !d?.paymentModes && !d?.expenseCategories && !d?.mess && !d?.visitors && !d?.absentees)
    return null;
  const maxExp = Math.max(1, ...(d.expenseCategories || []).map((e: any) => Number(e.amount)));
  return (
    <div className="mb-4 grid gap-4 lg:grid-cols-3">
      {fi && (
        <Card title="Dues ageing" accent="#f97316">
          <ul className="space-y-3">
            {fi.ageing.map((a: any) => {
              const max = Math.max(1, ...fi.ageing.map((x: any) => Number(x.amount)));
              return (
                <li key={a.label}>
                  <div className="mb-1 flex justify-between">
                    <span className="font-medium text-heading">{a.label}</span>
                    <span className="text-xs text-muted">
                      {inr(a.amount)} · {a.count}
                    </span>
                  </div>
                  <Meter pct={pct(Number(a.amount), max)} color="#f97316" />
                </li>
              );
            })}
          </ul>
          {fi.topDefaulters.length > 0 && (
            <ul className="mt-3 divide-y divide-line border-t border-line pt-2">
              {fi.topDefaulters.map((s: any) => (
                <li key={s.student_id} className="flex justify-between py-1.5">
                  <span className="truncate">{s.name}</span>
                  <b className="text-heading">{inr(s.amount)}</b>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {d.paymentModes && (
        <Card title="Payment modes" accent="#10b981">
          {d.paymentModes.length === 0 ? (
            <p className="m-auto py-6 text-muted">No payments in this period</p>
          ) : (
            <Donut
              center={inr(d.paymentModes.reduce((a: number, m: any) => a + Number(m.amount), 0))}
              sub="collected"
              parts={d.paymentModes.map((m: any, i: number) => ({
                label: m.mode,
                value: Number(m.amount),
                color: MODES[i % MODES.length],
              }))}
            />
          )}
        </Card>
      )}
      {d.expenseCategories && (
        <Card title="Expenses by category" accent="#ef4444">
          {d.expenseCategories.length === 0 ? (
            <p className="m-auto py-6 text-muted">No approved expenses in this period</p>
          ) : (
            <ul className="space-y-3">
              {d.expenseCategories.map((e: any) => (
                <li key={e.category}>
                  <div className="mb-1 flex justify-between">
                    <span className="font-medium capitalize text-heading">{e.category}</span>
                    <span className="text-xs text-muted">{inr(e.amount)}</span>
                  </div>
                  <Meter pct={pct(Number(e.amount), maxExp)} color="#ef4444" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {d.mess && (
        <Card title="Mess" accent="#ec4899">
          <ul className="divide-y divide-line">
            <Row label="Active subscribers" value={d.mess.subscribers} to="/mess/subscriptions" />
            <Row label="Monthly revenue" value={inr(d.mess.monthlyRevenue)} tone="success" />
            {Object.entries(d.mess.today).map(([k, c]) => (
              <Row key={k} label={`${k} today`} value={c as number} />
            ))}
          </ul>
        </Card>
      )}
      {d.visitors && (
        <Card title="Visitors" accent="#14b8a6">
          <ul className="divide-y divide-line">
            <Row label="Today" value={d.visitors.today} />
            <Row label="Currently inside" value={d.visitors.inside} tone="info" />
            <Row
              label="Awaiting approval"
              value={d.visitors.pending}
              to="/visitors"
              tone={d.visitors.pending ? 'warning' : 'muted'}
            />
          </ul>
        </Card>
      )}
      {d.absentees?.length > 0 && (
        <Card title="Most absences (7 days)" accent="#6366f1">
          <ul className="divide-y divide-line">
            {d.absentees.map((a: any) => (
              <Row
                key={a.student_id}
                label={a.name}
                value={`${a.days} d`}
                tone={a.days >= 3 ? 'danger' : 'warning'}
              />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
