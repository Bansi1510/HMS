import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  assignMemberRole,
  createMember,
  fetchMemberRoles,
  fetchMembers,
  revokeMemberRole,
  setMemberStatus,
} from '../../slices/user/thunk';
import { clearMemberRoles, selectMemberRoles, selectMembers } from '../../slices/user/reducer';
import { fetchRoles } from '../../slices/role/thunk';
import { selectRoles } from '../../slices/role/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Empty, ErrorState, Field, PageHeader, Skeleton } from '../../components/ui/Common';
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
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const q = useAppSelector(selectMembers);
  const loadMembers = useCallback(
    () => void dispatch(fetchMembers({ page, limit: pageSize, q: search })),
    [dispatch, pageSize, page, search],
  );
  useEffect(loadMembers, [loadMembers]);
  const roleList = useAppSelector(selectRoles);
  const canViewRoles = can('role.view');
  useEffect(() => {
    if (canViewRoles) void dispatch(fetchRoles(false));
  }, [dispatch, canViewRoles]);
  const roles = { data: canViewRoles ? roleList.data : undefined };
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ mobile: '', name: '', roleId: '' });
  const [target, setTarget] = useState<Member | null>(null);
  const [pick, setPick] = useState('');
  const canViewMine = can('user_role.view');
  const targetId = target?.id;
  const mineState = useAppSelector(selectMemberRoles);
  useEffect(() => {
    dispatch(clearMemberRoles());
    if (targetId && canViewMine) void dispatch(fetchMemberRoles(targetId));
  }, [dispatch, targetId, canViewMine]);
  const mine = {
    isLoading: !!target && canViewMine && firstLoad(mineState, mineState.data.length > 0),
    data: mineState.data,
  };
  const refresh = () => {
    loadMembers();
    if (targetId && canViewMine) void dispatch(fetchMemberRoles(targetId));
  };
  const create = useAction();
  const assign = useAction();
  const revoke = useAction();
  const setStatus = useAction();
  const doCreate = () =>
    create.run(
      createMember({
        mobile: f.mobile,
        ...(f.name ? { name: f.name } : {}),
        ...(f.roleId ? { roleIds: [f.roleId] } : {}),
      }),
      () => {
        toast('success', 'User added');
        setAdd(false);
        setF({ mobile: '', name: '', roleId: '' });
        refresh();
      },
    );
  const doAssign = () =>
    assign.run(assignMemberRole({ memberId: target!.id, roleId: pick }), () => {
      toast('success', 'Role assigned');
      setPick('');
      refresh();
    });
  const doRevoke = (id: string) =>
    revoke.run(revokeMemberRole(id), () => {
      toast('success', 'Role removed');
      refresh();
    });
  const doSetStatus = (id: string, status: string) =>
    setStatus.run(setMemberStatus({ id, status }), () => {
      toast('success', 'Status updated');
      refresh();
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
        {firstLoad(q, !!q.data.meta) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={loadMembers} />
        ) : !q.data.rows.length ? (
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
                            doSetStatus(m.id, m.status === 'active' ? 'suspended' : 'active')
                          }
                        >
                          {m.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
              paging={{
                onLimit: setPageSize,
                page: q.data.meta!.page,
                limit: q.data.meta!.limit,
                total: q.data.meta!.total,
                onPage: setPage,
              }}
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
              disabled={create.pending || f.mobile.trim().length < 10}
              onClick={doCreate}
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
            <Select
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
            </Select>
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
                  <button className="btn-light btn-sm text-danger" onClick={() => doRevoke(r.id)}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {can('user_role.add') && (
          <div className="flex gap-2">
            <Select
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
            </Select>
            <button className="btn-primary" disabled={!pick || assign.pending} onClick={doAssign}>
              Assign
            </button>
          </div>
        )}
      </Modal>
    </>
  );
}
