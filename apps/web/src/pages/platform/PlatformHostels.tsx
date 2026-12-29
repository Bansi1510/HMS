import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { qs } from '../../lib/api';
import { Badge, Empty, ErrorState, PageHeader, Pagination, Skeleton } from '../../components/ui/Common';

const date = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
export default function PlatformHostels() {
  const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['p-hostels', page, search, type, status], queryFn: () => papi<any>(`/hostels${qs({ page, limit: 15, q: search, type, status })}`), placeholderData: (p) => p });
  const s = q.data?.summary;
  return (<>
    <PageHeader title="All hostels" />
    <div className="mb-4 grid gap-4 sm:grid-cols-3">{[['Hostels', s?.hostels], ['Organizations', s?.organizations], ['Total beds', s?.beds]].map(([l, v]) => <div key={l as string} className="card p-4"><p className="text-xs uppercase text-muted">{l}</p><p className="text-2xl font-semibold text-heading">{v ?? '—'}</p></div>)}</div>
    <div className="card">
      <div className="flex flex-wrap gap-2 border-b border-line p-3">
        <input className="input max-w-xs" placeholder="Search hostel, code or organization…" aria-label="Search hostels" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input w-36" aria-label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All types</option><option>boys</option><option>girls</option><option>coed</option></select>
        <select className="input w-36" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option>active</option><option>inactive</option></select></div>
      {q.isLoading ? <Skeleton /> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : !q.data.rows.length ? <Empty title="No hostels found" /> : (<>
        <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Hostel</th><th className="th">Organization</th><th className="th">Branch</th><th className="th">Type</th><th className="th">Status</th><th className="th text-right">Beds</th><th className="th">Occupancy</th><th className="th">Created</th></tr></thead>
          <tbody>{q.data.rows.map((h: any) => { const usable = h.total_beds - h.maintenance; const p = usable ? Math.round(((h.occupied + h.reserved) / usable) * 100) : 0; return (
            <tr key={h.id}><td className="td"><b className="text-heading">{h.name}</b><div className="text-xs text-muted">{h.code}</div></td>
              <td className="td">{h.organization_name} {h.organization_status !== 'active' && <Badge tone="warning">{h.organization_status}</Badge>}</td><td className="td">{h.branch_name || '—'}</td>
              <td className="td capitalize">{h.type}</td><td className="td"><Badge tone={h.status === 'active' ? 'success' : 'muted'}>{h.status}</Badge></td>
              <td className="td text-right">{h.total_beds}<div className="text-xs text-muted">{h.available} free</div></td>
              <td className="td w-40"><div className="h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-primary" style={{ width: `${p}%` }} /></div><span className="text-xs text-muted">{p}%</span></td>
              <td className="td">{date(h.created_at)}</td></tr>); })}</tbody></table></div>
        <Pagination page={q.data.meta.page} limit={q.data.meta.limit} total={q.data.meta.total} onPage={setPage} /></>)}
    </div>
    <p className="mt-3 text-xs text-muted">Read-only overview. Bed counts only — no student or financial data is shown here.</p>
  </>);
}
