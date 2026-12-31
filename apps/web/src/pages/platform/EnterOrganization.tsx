import { ReactNode, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { sessionStore } from '../../lib/api';
import { supportSession } from '../../lib/support';
import { usePlatform } from './PlatformApp';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Skeleton, Spinner, errMsg } from '../../components/ui/Common';

/** Opens the hostel (organization) in the main app as the chosen user. System Admin only; no permission checks apply inside. */
export function useLogin(orgId: string) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: (a?: { userId?: string; hostelId?: string }) =>
      papi<any>(`/organizations/${orgId}/enter`, { body: a?.userId ? { userId: a.userId } : {} }),
    onSuccess: (d, a) => {
      const hostelId = a?.hostelId;
      sessionStore.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      supportSession.set({ organization: d.organization.name, expiresAt: d.expiresAt });
      window.location.assign(hostelId ? `/hostel-dashboard/${hostelId}` : '/');
    },
    onError: (e) => toast('error', errMsg(e)),
  });
}

function Users({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['platform-members', id],
    queryFn: () => papi<any[]>(`/organizations/${id}/members`),
  });
  const go = useLogin(id);
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Login as — ${name}`}
      footer={
        <button className="btn-light" onClick={onClose}>
          Close
        </button>
      }
    >
      {q.isLoading ? (
        <Skeleton rows={4} />
      ) : (
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted">
                <th className="p-2">Name</th>
                <th className="p-2">Username</th>
                <th className="p-2">Type</th>
                <th className="p-2">Roles</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((u) => (
                <tr key={u.user_id} className="border-t border-line">
                  <td className="p-2">
                    <b>{u.name || '—'}</b>
                    <div className="text-xs text-muted">{u.mobile}</div>
                  </td>
                  <td className="p-2 font-mono text-xs">{u.username || '—'}</td>
                  <td className="p-2 capitalize">{u.member_type}</td>
                  <td className="p-2">
                    {u.roles.length
                      ? u.roles.map((r: string) => (
                          <Badge key={r} tone="info">
                            {r}
                          </Badge>
                        ))
                      : '—'}
                  </td>
                  <td className="p-2 text-right">
                    <button
                      className="btn-primary btn-sm"
                      disabled={go.isPending || u.user_status !== 'active'}
                      onClick={() => go.mutate({ userId: u.user_id })}
                    >
                      {go.isPending && go.variables?.userId === u.user_id ? (
                        <Spinner />
                      ) : (
                        'Login as'
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** Mock login for System Admins: "Open" signs straight into the hostel (as its owner); "Users" picks any staff / user. */
export function EnterOrganization({
  id,
  name,
  children = 'Mock login',
}: {
  id: string;
  name: string;
  children?: ReactNode;
}) {
  const { admin } = usePlatform();
  const [users, setUsers] = useState(false);
  const go = useLogin(id);
  if (admin.role !== 'super_admin') return null;
  return (
    <>
      <button
        className="btn-primary btn-sm"
        disabled={go.isPending}
        onClick={() => go.mutate(undefined)}
        title={`Sign in to ${name} immediately`}
      >
        {go.isPending && !go.variables?.userId ? <Spinner /> : children}
      </button>
      <button className="btn-light btn-sm" onClick={() => setUsers(true)}>
        Users
      </button>
      {users && <Users id={id} name={name} onClose={() => setUsers(false)} />}
    </>
  );
}
