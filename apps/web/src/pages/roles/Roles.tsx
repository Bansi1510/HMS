import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  cloneRole,
  deleteRole,
  fetchRoles,
  saveRole,
  setRoleActive,
} from '../../slices/role/thunk';
import { selectRoles } from '../../slices/role/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal, Confirm } from '../../components/ui/Modal';
import { Badge, Empty, ErrorState, Field, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

export interface Role {
  id: string;
  code: string;
  name: string;
  description?: string;
  isSystem: boolean;
  isProtected: boolean;
  grantsAll: boolean;
  isActive: boolean;
  permissionCount: number;
  assignmentCount: number;
}

// Role & Rights list — same flow as College ERP: role table -> "Assign permission" opens the rights tree.
export default function Roles() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const nav = useNavigate();
  const [inactive, setInactive] = useState(false);
  const q = useAppSelector(selectRoles);
  const load = useCallback(() => void dispatch(fetchRoles(inactive)), [dispatch, inactive]);
  useEffect(load, [load]);
  const [edit, setEdit] = useState<Partial<Role> | null>(null);
  const [clone, setClone] = useState<Role | null>(null);
  const [del, setDel] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const refresh = load;
  const save = useAction();
  const cloneM = useAction();
  const toggle = useAction();
  const remove = useAction();
  const doSave = () =>
    save.run(saveRole({ id: edit?.id, name, description: desc }), () => {
      toast('success', 'Role saved');
      setEdit(null);
      refresh();
    });
  const doClone = () =>
    cloneM.run(cloneRole({ id: clone!.id, name }), () => {
      toast('success', 'Role cloned');
      setClone(null);
      refresh();
    });
  const doToggle = (r: Role) =>
    toggle.run(setRoleActive({ id: r.id, active: !r.isActive }), () => {
      toast('success', 'Role updated');
      refresh();
    });
  const doRemove = () =>
    remove.run(
      deleteRole(del!.id),
      () => {
        toast('success', 'Role removed');
        setDel(null);
        refresh();
      },
      () => setDel(null),
    );

  const open = (r?: Role) => {
    setEdit(r ?? {});
    setName(r?.name ?? '');
    setDesc(r?.description ?? '');
  };
  return (
    <>
      <PageHeader
        title="Roles & Rights"
        trail={['Administration']}
        actions={
          can('role.add') && (
            <button className="btn-primary" onClick={() => open()}>
              <Icon name="plus" size={14} />
              Add role
            </button>
          )
        }
      />
      <div className="card">
        <div className="flex items-center justify-between border-b border-line p-3">
          <span className="font-medium text-heading">Roles</span>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={inactive}
              onChange={(e) => setInactive(e.target.checked)}
            />
            Show inactive
          </label>
        </div>
        {firstLoad(q, q.data.length > 0) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={load} />
        ) : !q.data.length ? (
          <Empty title="No roles" />
        ) : (
          <Grid
            label="Roles"
            rows={q.data}
            columns={[
              {
                key: 'name',
                title: 'Role',
                minWidth: 180,
                render: (r: any) => (
                  <>
                    <div className="font-medium text-heading">{r.name}</div>
                    <div className="text-xs text-muted">{r.description}</div>
                  </>
                ),
              },
              {
                key: 'isProtected',
                title: 'Type',
                render: (r: any) =>
                  r.isProtected ? (
                    <Badge tone="warning">Protected</Badge>
                  ) : r.isSystem ? (
                    <Badge tone="info">System</Badge>
                  ) : (
                    <Badge tone="muted">Custom</Badge>
                  ),
              },
              {
                key: 'permissionCount',
                title: 'Rights',
                dataType: 'number',
                render: (r: any) => (r.grantsAll ? 'All' : r.permissionCount),
              },
              { key: 'assignmentCount', title: 'Users', dataType: 'number' },
              {
                key: 'isActive',
                title: 'Status',
                render: (r: any) => (
                  <Badge tone={r.isActive ? 'success' : 'danger'}>
                    {r.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                ),
              },
              {
                key: '_actions',
                title: 'Actions',
                align: 'right',
                sortable: false,
                fixed: 'right',
                minWidth: 260,
                render: (r: any) => (
                  <div className="flex justify-end gap-1">
                    {can('role.assign_permission') && (
                      <button
                        className="btn-soft btn-sm"
                        onClick={() => nav(`/admin/roles/${r.id}/rights`)}
                        title="Assign permissions"
                      >
                        <Icon name="key" size={14} />
                        Rights
                      </button>
                    )}
                    {can('role.add') && !r.grantsAll && (
                      <button
                        className="btn-light btn-sm"
                        title="Clone"
                        onClick={() => {
                          setClone(r);
                          setName(`${r.name} copy`);
                        }}
                      >
                        <Icon name="copy" size={14} />
                      </button>
                    )}
                    {can('role.edit') && !r.isProtected && (
                      <button className="btn-light btn-sm" title="Edit" onClick={() => open(r)}>
                        <Icon name="edit" size={14} />
                      </button>
                    )}
                    {can('role.edit') && !r.isProtected && (
                      <button className="btn-light btn-sm" onClick={() => doToggle(r)}>
                        {r.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                    {can('role.delete') && !r.isSystem && (
                      <button
                        className="btn-light btn-sm text-danger"
                        title="Delete"
                        onClick={() => setDel(r)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </div>
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Edit role' : 'Add role'}
        footer={
          <>
            <button className="btn-light" onClick={() => setEdit(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!name.trim() || save.pending}
              onClick={doSave}
            >
              Save
            </button>
          </>
        }
      >
        <Field label="Role name" required>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            disabled={!!edit?.isSystem}
          />
        </Field>
        <Field label="Description">
          <textarea
            className="input"
            rows={3}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            maxLength={500}
          />
        </Field>
      </Modal>
      <Modal
        open={!!clone}
        onClose={() => setClone(null)}
        title={`Clone “${clone?.name}”`}
        footer={
          <>
            <button className="btn-light" onClick={() => setClone(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={!name.trim() || cloneM.pending}
              onClick={doClone}
            >
              Clone
            </button>
          </>
        }
      >
        <Field label="New role name" required>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <p className="text-xs text-muted">
          Copies all rights; you can only copy rights you hold yourself.
        </p>
      </Modal>
      <Confirm
        open={!!del}
        danger
        title="Delete role"
        message={`Delete “${del?.name}”? Roles that were ever assigned are deactivated instead, to keep history.`}
        confirmText="Delete"
        busy={remove.pending}
        onConfirm={doRemove}
        onClose={() => setDel(null)}
      />
    </>
  );
}
