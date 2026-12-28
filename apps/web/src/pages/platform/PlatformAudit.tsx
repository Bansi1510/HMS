import { useQuery } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
export default function PlatformAudit() {
  const q = useQuery({ queryKey: ['p-audit'], queryFn: () => papi<any[]>('/audit-logs?limit=100') });
  return (<><PageHeader title="Platform Audit Log" />
    <div className="card">{q.isLoading ? <Skeleton /> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : !q.data?.length ? <Empty /> : (
      <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">When</th><th className="th">Admin</th><th className="th">Action</th><th className="th">Detail</th><th className="th">IP</th></tr></thead>
        <tbody>{q.data.map((l) => <tr key={l.id}><td className="td whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td><td className="td">{l.admin_name}</td><td className="td"><Badge>{l.action}</Badge></td><td className="td max-w-sm truncate text-xs text-muted" title={JSON.stringify(l.detail)}>{l.detail ? JSON.stringify(l.detail) : ''}</td><td className="td">{l.ip}</td></tr>)}</tbody></table></div>)}</div></>);
}
