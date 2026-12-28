import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, Empty, ErrorState, PageHeader, Skeleton, errMsg } from '../../components/ui/Common';

const when = (s: string) => new Date(s).toLocaleString();
export default function Account() {
  const { logout } = useAuth(); const { toast } = useToast(); const qc = useQueryClient();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<any[]>('/auth/sessions') });
  const history = useQuery({ queryKey: ['login-history'], queryFn: () => api<any[]>('/auth/login-history') });
  const kill = useMutation({ mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }), onSuccess: () => { toast('success', 'Device signed out'); void qc.invalidateQueries({ queryKey: ['sessions'] }); }, onError: (e) => toast('error', errMsg(e)) });
  const all = useMutation({ mutationFn: () => api('/auth/logout-all', { method: 'POST', body: {} }), onSuccess: () => void logout(), onError: (e) => toast('error', errMsg(e)) });
  return (
    <>
      <PageHeader title="Sessions & Security" />
      <div className="card mb-4">
        <div className="flex items-center justify-between border-b border-line p-3"><span className="font-medium text-heading">Signed-in devices</span><button className="btn-danger btn-sm" disabled={all.isPending} onClick={() => all.mutate()}>Logout from all devices</button></div>
        {sessions.isLoading ? <Skeleton rows={3} /> : sessions.isError ? <ErrorState error={sessions.error} /> : !sessions.data?.length ? <Empty /> : (
          <table className="w-full"><thead><tr><th className="th">Device</th><th className="th">IP</th><th className="th">Last active</th><th className="th" /></tr></thead>
            <tbody>{sessions.data.map((s) => <tr key={s.id}><td className="td">{s.deviceName || s.platform || 'Unknown'} {s.current && <Badge tone="success">This device</Badge>}</td><td className="td">{s.ip}</td><td className="td">{when(s.lastSeenAt)}</td>
              <td className="td text-right">{!s.current && <button className="btn-light btn-sm" onClick={() => kill.mutate(s.id)}>Sign out</button>}</td></tr>)}</tbody></table>)}
      </div>
      <div className="card">
        <div className="border-b border-line p-3 font-medium text-heading">Login history</div>
        {history.isLoading ? <Skeleton rows={4} /> : !history.data?.length ? <Empty /> : (
          <div className="max-h-96 overflow-auto"><table className="w-full"><thead><tr><th className="th">When</th><th className="th">Event</th><th className="th">Result</th><th className="th">IP</th></tr></thead>
            <tbody>{history.data.map((h, i) => <tr key={i}><td className="td">{when(h.created_at)}</td><td className="td">{h.event}</td><td className="td"><Badge tone={h.success ? 'success' : 'danger'}>{h.success ? 'Success' : h.reason || 'Failed'}</Badge></td><td className="td">{h.ip}</td></tr>)}</tbody></table></div>)}
      </div>
    </>
  );
}
