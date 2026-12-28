import { useQuery } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

const inr = (v: string | number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
export default function PlatformDashboard() {
  const q = useQuery({ queryKey: ['p-dash'], queryFn: () => papi<any>('/dashboard') });
  if (q.isLoading) return <Skeleton rows={6} />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const d = q.data; const o = d.organizations;
  const cards = [['Organizations', o.total, 'building', 'text-primary bg-primary/10'], ['Active', o.active, 'check', 'text-success bg-success/10'], ['Suspended', o.suspended, 'lock', 'text-danger bg-danger/10'], ['New (30 days)', o.new_30d, 'plus', 'text-info bg-info/10'], ['Users', d.users, 'users', 'text-warning bg-warning/15'], ['Branches', d.branches, 'branch', 'text-secondary bg-secondary/10'], ['Active subscriptions', d.subscriptions.active, 'check', 'text-success bg-success/10'], ['On trial', d.subscriptions.trialing, 'alert', 'text-info bg-info/10'], ['Lapsed / past due', d.subscriptions.lapsed + d.subscriptions.past_due, 'alert', 'text-danger bg-danger/10'], ['Revenue (this month)', inr(d.revenue.this_month), 'wallet', 'text-success bg-success/10'], ['Revenue (all time)', inr(d.revenue.total), 'wallet', 'text-primary bg-primary/10'], ['Pending manual payments', d.pendingManualPayments, 'wallet', 'text-warning bg-warning/15']] as const;
  return (<>
    <PageHeader title="Platform Dashboard" />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{cards.map(([t, v, i, tone]) => (
      <div key={t} className="card flex items-center justify-between p-5"><div><div className="text-xs font-medium uppercase text-muted">{t}</div><div className="mt-1 text-2xl font-semibold text-heading">{v}</div></div><div className={`grid h-11 w-11 place-items-center rounded ${tone}`}><Icon name={i} size={22} /></div></div>))}</div>
    <div className="card mt-4"><div className="border-b border-line p-3 font-medium text-heading">Recent registrations</div>
      <table className="w-full"><thead><tr><th className="th">Organization</th><th className="th">Members</th><th className="th">Status</th><th className="th">Registered</th></tr></thead>
        <tbody>{d.recentOrganizations.map((r: any) => <tr key={r.id}><td className="td font-medium text-heading">{r.name}</td><td className="td">{r.members}</td><td className="td"><Badge tone={r.status === 'active' ? 'success' : 'danger'}>{r.status}</Badge></td><td className="td">{new Date(r.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>
  </>);
}
