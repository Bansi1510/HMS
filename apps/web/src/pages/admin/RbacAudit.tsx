import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
export default function RbacAudit() {
  const q = useQuery({ queryKey: ['rbac-audit'], queryFn: () => api<any[]>('/rbac/audit') });
  return (
    <>
      <PageHeader title="Access Audit Log" trail={['Administration']} />
      <div className="card">{q.isLoading ? <Skeleton /> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : !q.data?.length ? <Empty /> : (
        <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">When</th><th className="th">Action</th><th className="th">Entity</th><th className="th">Details</th></tr></thead>
          <tbody>{q.data.map((l) => <tr key={l.id}><td className="td whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td><td className="td"><Badge>{l.action}</Badge></td><td className="td">{l.entity}</td>
            <td className="td max-w-md truncate text-xs text-muted" title={JSON.stringify(l.after)}>{l.after ? JSON.stringify(l.after) : ''}</td></tr>)}</tbody></table></div>)}</div>
    </>
  );
}
