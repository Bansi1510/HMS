import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Grid } from '../../components/ui/Grid';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, Empty, ErrorState, PageHeader, Skeleton, errMsg } from '../../components/ui/Common';

const when = (s: string) => new Date(s).toLocaleString();
export default function Account() {
  const { logout } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api<any[]>('/auth/sessions'),
  });
  const history = useQuery({
    queryKey: ['login-history'],
    queryFn: () => api<any[]>('/auth/login-history'),
  });
  const kill = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('success', 'Device signed out');
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const all = useMutation({
    mutationFn: () => api('/auth/logout-all', { method: 'POST', body: {} }),
    onSuccess: () => void logout(),
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <>
      <PageHeader title="Sessions & Security" />
      <div className="card mb-4">
        <div className="flex items-center justify-between border-b border-line p-3">
          <span className="font-medium text-heading">Signed-in devices</span>
          <button
            className="btn-danger btn-sm"
            disabled={all.isPending}
            onClick={() => all.mutate()}
          >
            Logout from all devices
          </button>
        </div>
        {sessions.isLoading ? (
          <Skeleton rows={3} />
        ) : sessions.isError ? (
          <ErrorState error={sessions.error} />
        ) : !sessions.data?.length ? (
          <Empty />
        ) : (
          <Grid
            label="Signed-in devices"
            rows={sessions.data}
            columns={[
              {
                key: 'deviceName',
                title: 'Device',
                minWidth: 180,
                render: (s: any) => (
                  <>
                    {s.deviceName || s.platform || 'Unknown'}{' '}
                    {s.current && <Badge tone="success">This device</Badge>}
                  </>
                ),
              },
              { key: 'ip', title: 'IP' },
              { key: 'lastSeenAt', title: 'Last active', render: (s: any) => when(s.lastSeenAt) },
              {
                key: '_actions',
                title: '',
                sortable: false,
                align: 'right',
                width: 110,
                render: (s: any) =>
                  !s.current ? (
                    <button className="btn-light btn-sm" onClick={() => kill.mutate(s.id)}>
                      Sign out
                    </button>
                  ) : null,
              },
            ]}
          />
        )}
      </div>
      <div className="card">
        <div className="border-b border-line p-3 font-medium text-heading">Login history</div>
        {history.isLoading ? (
          <Skeleton rows={4} />
        ) : !history.data?.length ? (
          <Empty />
        ) : (
          <Grid
            label="Login history"
            rows={history.data.map((h: any, i: number) => ({ __i: i, ...h }))}
            keyField="__i"
            columns={[
              { key: 'created_at', title: 'When', render: (h: any) => when(h.created_at) },
              { key: 'event', title: 'Event' },
              {
                key: 'success',
                title: 'Result',
                render: (h: any) => (
                  <Badge tone={h.success ? 'success' : 'danger'}>
                    {h.success ? 'Success' : h.reason || 'Failed'}
                  </Badge>
                ),
              },
              { key: 'ip', title: 'IP' },
            ]}
          />
        )}
      </div>
    </>
  );
}
