import { useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
  Skeleton,
  errMsg,
} from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

interface Member {
  id: string;
  member_type: string;
  status: string;
  name?: string;
  mobile: string;
  roles: { id: string; name: string }[];
}
export default function Users() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['members', page, search],
    queryFn: () =>
      api<{ rows: Member[]; meta: any }>(
        `/organizations/members${qs({ page, limit: 10, q: search })}`,
      ),
    placeholderData: (p) => p,
  });
  const roles = useQuery({
    queryKey: ['roles', false],
    queryFn: () => api<any[]>('/rbac/roles'),
    enabled: can('role.view'),
  });
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ mobile: '', name: '', roleId: '' });
  const [target, setTarget] = useState<Member | null>(null);
  const [pick, setPick] = useState('');
  const mine = useQuery({
    queryKey: ['member-roles', target?.id],
    queryFn: () => api<any[]>(`/rbac/members/${target!.id}/roles`),
    enabled: !!target && can('user_role.view'),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['members'] });
    void qc.invalidateQueries({ queryKey: ['member-roles'] });
  };
  const create = useMutation({
    mutationFn: () =>
      api('/organizations/members', {
        body: {
          mobile: f.mobile,
          ...(f.name ? { name: f.name } : {}),
          ...(f.roleId ? { roleIds: [f.roleId] } : {}),
        },
      }),
    onSuccess: () => {
      toast('success', 'User added');
      setAdd(false);
      setF({ mobile: '', name: '', roleId: '' });
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const assign = useMutation({
    mutationFn: () => api(`/rbac/members/${target!.id}/roles`, { body: { roleId: pick } }),
    onSuccess: () => {
      toast('success', 'Role assigned');
      setPick('');
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/rbac/user-roles/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('success', 'Role removed');
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/organizations/members/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => {
      toast('success', 'Status updated');
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <>
      <PageHeader
        title="Users"
        trail={['Administration']}
        actions={
          can('org_user.add') && (
            <button className="btn-primary" onClick={() => setAdd(true)}>
              <Icon name="plus" size={14} />
              Add user
            </button>
          )
        }
      />
      <div className="card">
        <div className="border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search name or mobile…"
            aria-label="Search users"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.rows.length ? (
          <Empty title="No users found" />
        ) : (
          <>
            <Grid
              label="Users"
              rows={q.data.rows}
              columns={[
                {
                  key: 'name',
                  title: 'Name',
                  minWidth: 150,
                  render: (m: any) => (
                    <span className="font-medium text-heading">{m.name || '—'}</span>
                  ),
                },
                { key: 'mobile', title: 'Mobile' },
                {
                  key: 'member_type',
                  title: 'Type',
                  render: (m: any) => <span className="capitalize">{m.member_type}</span>,
                },
                {
                  key: 'roles',
                  title: 'Roles',
                  sortable: false,
                  minWidth: 160,
                  render: (m: any) => (
                    <div className="flex flex-wrap gap-1">
                      {m.roles.length ? (
                        m.roles.map((r: any) => <Badge key={r.id}>{r.name}</Badge>)
                      ) : (
                        <span className="text-muted">No role</span>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'status',
                  title: 'Status',
                  width: 110,
                  render: (m: any) => (
                    <Badge tone={m.status === 'active' ? 'success' : 'danger'}>{m.status}</Badge>
                  ),
                },
                {
                  key: '_actions',
                  title: 'Actions',
                  align: 'right',
                  sortable: false,
                  fixed: 'right',
                  width: 200,
                  render: (m: any) => (
                    <div className="flex justify-end gap-1">
                      {can('user_role.view') && (
                        <button className="btn-soft btn-sm" onClick={() => setTarget(m)}>
                          <Icon name="shield" size={13} />
                          Roles
                        </button>
                      )}
                      {can('org_user.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() =>
                            setStatus.mutate({
                              id: m.id,
                              status: m.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                        >
                          {m.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination
              page={q.data.meta.page}
              limit={q.data.meta.limit}
              total={q.data.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      <Modal
        open={add}
        onClose={() => setAdd(false)}
        title="Add user"
        footer={
          <>
            <button className="btn-light" onClick={() => setAdd(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={create.isPending || f.mobile.trim().length < 10}
              onClick={() => create.mutate()}
            >
              Add
            </button>
          </>
        }
      >
        <Field label="Mobile number" required>
          <input
            className="input"
            value={f.mobile}
            onChange={(e) => setF({ ...f, mobile: e.target.value })}
            placeholder="10-digit or +91…"
          />
        </Field>
        <Field label="Full name">
          <input
            className="input"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
        </Field>
        {can('user_role.add') && (
          <Field label="Initial role">
            <select
              className="input"
              value={f.roleId}
              onChange={(e) => setF({ ...f, roleId: e.target.value })}
            >
              <option value="">No role</option>
              {roles.data
                ?.filter((r) => !r.isProtected)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <p className="text-xs text-muted">The person signs in with an OTP sent to this number.</p>
      </Modal>
      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={`Roles — ${target?.name || target?.mobile}`}
        footer={
          <button className="btn-light" onClick={() => setTarget(null)}>
            Close
          </button>
        }
      >
        {mine.isLoading ? (
          <Skeleton rows={3} />
        ) : (mine.data || []).length === 0 ? (
          <p className="mb-3 text-muted">No active roles.</p>
        ) : (
          <ul className="mb-4 divide-y divide-line rounded border border-line">
            {mine.data!.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-3 py-2">
                <span>{r.role.name}</span>
                {can('user_role.delete') && (
                  <button
                    className="btn-light btn-sm text-danger"
                    onClick={() => revoke.mutate(r.id)}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {can('user_role.add') && (
          <div className="flex gap-2">
            <select
              className="input"
              aria-label="Role to assign"
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              <option value="">Select a role…</option>
              {roles.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              className="btn-primary"
              disabled={!pick || assign.isPending}
              onClick={() => assign.mutate()}
            >
              Assign
            </button>
          </div>
        )}
      </Modal>
    </>
  );
}
