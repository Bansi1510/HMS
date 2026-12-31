import { useEffect } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchLoginHistory,
  fetchSessions,
  killSession,
  logoutAllDevices,
} from '../../slices/account/thunk';
import { selectLoginHistory, selectSessions } from '../../slices/account/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';

const when = (s: string) => new Date(s).toLocaleString();
export default function Account() {
  const { logout } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const sessions = useAppSelector(selectSessions);
  const history = useAppSelector(selectLoginHistory);
  useEffect(() => {
    void dispatch(fetchSessions());
    void dispatch(fetchLoginHistory());
  }, [dispatch]);
  const kill = useAction();
  const all = useAction();
  return (
    <>
      <PageHeader title="Sessions & Security" />
      <div className="card mb-4">
        <div className="flex items-center justify-between border-b border-line p-3">
          <span className="font-medium text-heading">Signed-in devices</span>
          <button
            className="btn-danger btn-sm"
            disabled={all.pending}
            onClick={() => all.run(logoutAllDevices(), () => void logout())}
          >
            Logout from all devices
          </button>
        </div>
        {firstLoad(sessions, sessions.data.length > 0) ? (
          <Skeleton rows={3} />
        ) : sessions.status === 'error' ? (
          <ErrorState error={failureError(sessions.error)} />
        ) : !sessions.data.length ? (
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
                    <button
                      className="btn-light btn-sm"
                      onClick={() =>
                        kill.run(killSession(s.id), () => {
                          toast('success', 'Device signed out');
                          void dispatch(fetchSessions());
                        })
                      }
                    >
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
        {firstLoad(history, history.data.length > 0) ? (
          <Skeleton rows={4} />
        ) : !history.data.length ? (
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
