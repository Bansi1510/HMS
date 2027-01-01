import { useCallback, useEffect, useMemo, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  deactivateCatalogueItem,
  fetchCatalogueAll,
  reorderCatalogue,
  saveCatalogueItem,
} from '../../slices/catalogue/thunk';
import { selectCatalogueAll } from '../../slices/catalogue/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import type { CatalogueKind } from '../../service/catalogue.service';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Empty, ErrorState, Field, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { IconPicker } from '../../components/ui/IconPicker';

export type Kind = CatalogueKind;
interface Right {
  id: string;
  organizationId: string | null;
  moduleId: string;
  action: string;
  name: string;
  isEnforced: boolean;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
}
interface Mod {
  id: string;
  organizationId: string | null;
  groupId: string;
  code: string;
  name: string;
  routePath?: string;
  icon?: string;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  rights: Right[];
}
interface Grp {
  id: string;
  organizationId: string | null;
  code: string;
  name: string;
  icon?: string;
  description?: string;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  modules: Mod[];
}

// Group / Module / Rights management (College ERP "Module Master"). System rows are read-only for organizations;
// anything you add here is stored for your organization and only becomes grantable if the backend implements it.
export default function Catalogue({ initial = 'group' }: { initial?: Kind }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [tab, setTab] = useState<Kind>(initial);
  const [gid, setGid] = useState('');
  const [mid, setMid] = useState('');
  const q = useAppSelector(selectCatalogueAll);
  const refresh = useCallback(() => void dispatch(fetchCatalogueAll()), [dispatch]);
  useEffect(refresh, [refresh]);
  const groups = q.data as Grp[];
  const modules = useMemo(
    () => groups.filter((g) => !gid || g.id === gid).flatMap((g) => g.modules),
    [groups, gid],
  );
  const rights = useMemo(
    () =>
      modules
        .filter((m) => !mid || m.id === mid)
        .flatMap((m) => m.rights.map((r) => ({ ...r, moduleName: m.name }))),
    [modules, mid],
  );
  const [form, setForm] = useState<{ kind: Kind; row?: any } | null>(null);
  const [v, setV] = useState<Record<string, any>>({});
  const [del, setDel] = useState<{ kind: Kind; row: any } | null>(null);

  const open = (kind: Kind, row?: any) => {
    setForm({ kind, row });
    setV(
      row
        ? {
            name: row.name,
            icon: row.icon ?? '',
            routePath: row.routePath ?? '',
            description: row.description ?? '',
            sortOrder: row.sortOrder,
            groupId: row.groupId,
            code: row.code ?? row.action,
          }
        : {
            name: '',
            icon: '',
            routePath: '',
            description: '',
            code: '',
            groupId: gid || groups[0]?.id,
            moduleId: mid || modules[0]?.id,
            action: '',
          },
    );
  };
  const save = useAction();
  const reactivate = useAction();
  const move = useAction();
  const doSave = () => {
    {
      const { kind, row } = form!;
      const strip = (o: Record<string, any>) =>
        Object.fromEntries(Object.entries(o).filter(([, x]) => x !== '' && x !== undefined));
      if (row) {
        const patch =
          kind === 'group'
            ? { name: v.name, icon: v.icon, description: v.description }
            : kind === 'module'
              ? { name: v.name, icon: v.icon, routePath: v.routePath, groupId: v.groupId }
              : { name: v.name };
        return save.run(saveCatalogueItem({ kind, id: row.id, body: strip(patch) }), saved);
      }
      const body =
        kind === 'group'
          ? { code: v.code, name: v.name, icon: v.icon, description: v.description }
          : kind === 'module'
            ? {
                groupId: v.groupId,
                code: v.code,
                name: v.name,
                icon: v.icon,
                routePath: v.routePath,
              }
            : { moduleId: v.moduleId, action: v.action, name: v.name };
      save.run(saveCatalogueItem({ kind, body: strip(body) }), saved);
    }
  };
  const saved = () => {
    toast('success', 'Saved');
    setForm(null);
    refresh();
  };
  const doReactivate = (kind: Kind, row: any) =>
    reactivate.run(saveCatalogueItem({ kind, id: row.id, body: { isActive: true } }), () => {
      toast('success', 'Activated');
      refresh();
    });
  const doMove = (kind: Kind, list: any[], i: number, d: number) => {
    const own = list.filter((x) => !x.isSystem).map((x) => x.id);
    const a = own.indexOf(list[i].id);
    const b = a + d;
    if (b < 0 || b >= own.length) return refresh();
    [own[a], own[b]] = [own[b], own[a]];
    move.run(reorderCatalogue({ kind, ids: own }), refresh);
  };
  const perm = (kind: Kind, a: 'add' | 'edit' | 'delete') => can(`permission_${kind}.${a}`);
  const rowActions = (kind: Kind, row: any, list: any[], i: number) =>
    row.isSystem || row.organizationId === null ? (
      <Badge tone="muted">System</Badge>
    ) : (
      <div className="flex justify-end gap-1">
        {perm(kind, 'edit') && (
          <>
            <button
              className="btn-light btn-sm"
              aria-label="Move up"
              onClick={() => doMove(kind, list, i, -1)}
            >
              <Icon name="up" size={13} />
            </button>
            <button
              className="btn-light btn-sm"
              aria-label="Move down"
              onClick={() => doMove(kind, list, i, 1)}
            >
              <Icon name="down" size={13} />
            </button>
            <button className="btn-light btn-sm" aria-label="Edit" onClick={() => open(kind, row)}>
              <Icon name="edit" size={13} />
            </button>
          </>
        )}
        {row.isActive
          ? perm(kind, 'delete') && (
              <button
                className="btn-light btn-sm text-danger"
                aria-label="Deactivate"
                onClick={() => setDel({ kind, row })}
              >
                <Icon name="trash" size={13} />
              </button>
            )
          : perm(kind, 'edit') && (
              <button className="btn-light btn-sm" onClick={() => doReactivate(kind, row)}>
                Activate
              </button>
            )}
      </div>
    );
  const status = (a: boolean) => (
    <Badge tone={a ? 'success' : 'danger'}>{a ? 'Active' : 'Inactive'}</Badge>
  );
  const tabs: [Kind, string][] = [
    ['group', 'Groups'],
    ['module', 'Modules'],
    ['right', 'Rights'],
  ];
  return (
    <>
      <PageHeader
        title="Permission Catalogue"
        trail={['Administration']}
        actions={
          perm(tab, 'add') && (
            <button className="btn-primary" onClick={() => open(tab)}>
              <Icon name="plus" size={14} />
              Add {tab}
            </button>
          )
        }
      />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex gap-1" role="tablist">
            {tabs.map(([k, l]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                className={tab === k ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
                onClick={() => setTab(k)}
              >
                {l}
              </button>
            ))}
          </div>
          {tab !== 'group' && (
            <Select
              className="input w-48"
              aria-label="Filter by group"
              value={gid}
              onChange={(e) => {
                setGid(e.target.value);
                setMid('');
              }}
            >
              <option value="">All groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          )}
          {tab === 'right' && (
            <Select
              className="input w-48"
              aria-label="Filter by module"
              value={mid}
              onChange={(e) => setMid(e.target.value)}
            >
              <option value="">All modules</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          )}
        </div>
        {firstLoad(q, q.data.length > 0) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={refresh} />
        ) : (
          <>
            {tab === 'group' &&
              (groups.length === 0 ? (
                <Empty />
              ) : (
                <Grid
                  label="Permission groups"
                  rows={groups}
                  columns={[
                    {
                      key: 'name',
                      title: 'Group',
                      minWidth: 160,
                      render: (g: any) => (
                        <span className="font-medium text-heading">{g.name}</span>
                      ),
                    },
                    { key: 'code', title: 'Code' },
                    {
                      key: 'icon',
                      title: 'Icon',
                      sortable: false,
                      render: (g: any) => <Icon name={g.icon} size={16} />,
                    },
                    {
                      key: 'modules',
                      title: 'Modules',
                      sortable: false,
                      render: (g: any) => g.modules.length,
                    },
                    { key: 'isActive', title: 'Status', render: (g: any) => status(g.isActive) },
                    {
                      key: '_actions',
                      title: 'Actions',
                      sortable: false,
                      align: 'right',
                      fixed: 'right',
                      minWidth: 200,
                      render: (g: any) => rowActions('group', g, groups, groups.indexOf(g)),
                    },
                  ]}
                />
              ))}
            {tab === 'module' &&
              (modules.length === 0 ? (
                <Empty />
              ) : (
                <Grid
                  label="Permission modules"
                  rows={modules}
                  columns={[
                    {
                      key: 'name',
                      title: 'Module',
                      minWidth: 160,
                      render: (m: any) => (
                        <span className="font-medium text-heading">{m.name}</span>
                      ),
                    },
                    { key: 'code', title: 'Code' },
                    {
                      key: 'routePath',
                      title: 'Route',
                      render: (m: any) => <span className="text-muted">{m.routePath}</span>,
                    },
                    {
                      key: 'rights',
                      title: 'Rights',
                      sortable: false,
                      render: (m: any) => m.rights.length,
                    },
                    { key: 'isActive', title: 'Status', render: (m: any) => status(m.isActive) },
                    {
                      key: '_actions',
                      title: 'Actions',
                      sortable: false,
                      align: 'right',
                      fixed: 'right',
                      minWidth: 200,
                      render: (m: any) => rowActions('module', m, modules, modules.indexOf(m)),
                    },
                  ]}
                />
              ))}
            {tab === 'right' &&
              (rights.length === 0 ? (
                <Empty />
              ) : (
                <Grid
                  label="Permission rights"
                  rows={rights}
                  columns={[
                    {
                      key: 'name',
                      title: 'Right',
                      minWidth: 160,
                      render: (r: any) => (
                        <span className="font-medium text-heading">{r.name}</span>
                      ),
                    },
                    { key: 'moduleName', title: 'Module' },
                    {
                      key: 'action',
                      title: 'Key',
                      render: (r: any) => <span className="text-muted">{r.action}</span>,
                    },
                    {
                      key: 'isEnforced',
                      title: 'Backend',
                      render: (r: any) => (
                        <Badge tone={r.isEnforced ? 'success' : 'muted'}>
                          {r.isEnforced ? 'Implemented' : 'Not implemented'}
                        </Badge>
                      ),
                    },
                    { key: 'isActive', title: 'Status', render: (r: any) => status(r.isActive) },
                    {
                      key: '_actions',
                      title: 'Actions',
                      sortable: false,
                      align: 'right',
                      fixed: 'right',
                      minWidth: 200,
                      render: (r: any) => rowActions('right', r, rights, rights.indexOf(r)),
                    },
                  ]}
                />
              ))}
          </>
        )}
      </div>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={`${form?.row ? 'Edit' : 'Add'} ${form?.kind}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={save.pending || !v.name?.trim()}
              onClick={doSave}
            >
              Save
            </button>
          </>
        }
      >
        {form && (
          <>
            {form.kind === 'module' && (
              <Field label="Group" required>
                <Select
                  className="input"
                  value={v.groupId}
                  onChange={(e) => setV({ ...v, groupId: e.target.value })}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {form.kind === 'right' && !form.row && (
              <Field label="Module" required>
                <Select
                  className="input"
                  value={v.moduleId}
                  onChange={(e) => setV({ ...v, moduleId: e.target.value })}
                >
                  {groups
                    .flatMap((g) => g.modules)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
            {!form.row && (
              <Field
                label={
                  form.kind === 'right'
                    ? 'Action (e.g. view, approve)'
                    : 'Code (lowercase, underscores)'
                }
                required
              >
                <input
                  className="input"
                  value={form.kind === 'right' ? v.action : v.code}
                  onChange={(e) =>
                    setV({ ...v, [form.kind === 'right' ? 'action' : 'code']: e.target.value })
                  }
                />
              </Field>
            )}
            <Field label="Name" required>
              <input
                className="input"
                value={v.name}
                onChange={(e) => setV({ ...v, name: e.target.value })}
              />
            </Field>
            {form.kind !== 'right' && (
              <Field label="Icon">
                <IconPicker value={v.icon} onChange={(icon) => setV({ ...v, icon })} />
              </Field>
            )}
            {form.kind === 'module' && (
              <Field label="Route path">
                <input
                  className="input"
                  placeholder="/example"
                  value={v.routePath}
                  onChange={(e) => setV({ ...v, routePath: e.target.value })}
                />
              </Field>
            )}
            {form.kind === 'group' && (
              <Field label="Description">
                <textarea
                  className="input"
                  rows={2}
                  value={v.description}
                  onChange={(e) => setV({ ...v, description: e.target.value })}
                />
              </Field>
            )}
            {!form.row && (
              <p className="text-xs text-muted">
                Code and action define the permission key and cannot be changed later. A new right
                is only grantable if the backend implements that key.
              </p>
            )}
          </>
        )}
      </Modal>
      <DeleteDialog
        target={del ? { id: del.row.id, name: String(del?.row.name ?? '') } : null}
        entity={`permission_${del?.kind}`}
        singular={del?.kind ?? 'item'}
        onDelete={(id) => dispatch(deactivateCatalogueItem({ kind: del!.kind, id })).unwrap()}
        onDeleted={() => {
          toast('success', 'Deactivated');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
