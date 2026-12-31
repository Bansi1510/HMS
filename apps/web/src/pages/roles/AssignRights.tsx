import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchCatalogueTree } from '../../slices/catalogue/thunk';
import { selectCatalogueTree } from '../../slices/catalogue/reducer';
import { fetchRole, fetchRoles, saveRolePermissions } from '../../slices/role/thunk';
import { selectRole } from '../../slices/role/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

interface Right {
  id: string;
  action: string;
  name: string;
  isEnforced: boolean;
  isActive: boolean;
}
interface Mod {
  id: string;
  code: string;
  name: string;
  rights: Right[];
}
interface Grp {
  id: string;
  code: string;
  name: string;
  modules: Mod[];
}

// Rights tree: Group -> Module -> Right accordion with cascading checkboxes (College ERP "Assign Permission").
export default function AssignRights() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { reloadMe } = useAuth();
  const treeState = useAppSelector(selectCatalogueTree);
  const roleState = useAppSelector(selectRole);
  useEffect(() => {
    void dispatch(fetchCatalogueTree());
  }, [dispatch]);
  useEffect(() => {
    if (id) void dispatch(fetchRole(id));
  }, [dispatch, id]);
  const tree = { data: treeState.data as Grp[] };
  const role = { data: roleState.data };
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [openG, setOpenG] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [filter, setFilter] = useState('');
  useEffect(() => {
    if (role.data) {
      setSel(new Set(role.data.rightIds));
      setDirty(false);
    }
  }, [role.data]);

  const selectable = (m: Mod) => m.rights.filter((r) => r.isEnforced && r.isActive);
  const locked = role.data?.isProtected || role.data?.grantsAll;
  const groups = useMemo(
    () =>
      (tree.data || [])
        .map((g) => ({
          ...g,
          modules: g.modules.filter(
            (m) =>
              m.name.toLowerCase().includes(filter.toLowerCase()) ||
              g.name.toLowerCase().includes(filter.toLowerCase()),
          ),
        }))
        .filter((g) => g.modules.length),
    [tree.data, filter],
  );

  const flip = (ids: string[], on: boolean) => {
    const n = new Set(sel);
    ids.forEach((x) => (on ? n.add(x) : n.delete(x)));
    setSel(n);
    setDirty(true);
  };
  const state = (ids: string[]) => {
    const c = ids.filter((x) => sel.has(x)).length;
    return c === 0 ? 'none' : c === ids.length ? 'all' : 'some';
  };
  const save = useAction();
  const doSave = () =>
    save.run(saveRolePermissions({ id: id!, rightIds: [...sel] }), () => {
      toast('success', 'Permissions saved');
      setDirty(false);
      void dispatch(fetchRoles(false));
      void dispatch(fetchRole(id!));
      void reloadMe();
    });
  const Check = ({
    ids,
    label,
    disabled,
  }: {
    ids: string[];
    label: string;
    disabled?: boolean;
  }) => {
    const s = state(ids);
    return (
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          disabled={disabled || locked || !ids.length}
          checked={s === 'all'}
          ref={(el) => {
            if (el) el.indeterminate = s === 'some';
          }}
          onChange={(e) => flip(ids, e.target.checked)}
        />
        <span>{label}</span>
      </label>
    );
  };
  return (
    <>
      <PageHeader
        title="Assign Rights"
        trail={['Administration', 'Roles & Rights']}
        actions={
          <button className="btn-light" onClick={() => nav('/admin/roles')}>
            <Icon name="chevron-left" size={14} />
            Back
          </button>
        }
      />
      {firstLoad(treeState, treeState.data.length > 0) || firstLoad(roleState, !!roleState.data) ? (
        <div className="card">
          <Skeleton rows={8} />
        </div>
      ) : treeState.status === 'error' || roleState.status === 'error' ? (
        <div className="card">
          <ErrorState error={failureError(treeState.error || roleState.error)} />
        </div>
      ) : (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
            <div>
              <span className="font-medium text-heading">{role.data.name}</span>{' '}
              {locked && <Badge tone="warning">Full access — managed by the system</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <input
                className="input w-56"
                placeholder="Filter modules…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                aria-label="Filter modules"
              />
              <button
                className="btn-primary"
                disabled={!dirty || save.pending || locked}
                onClick={doSave}
              >
                {save.pending ? 'Saving…' : 'Save permissions'}
              </button>
            </div>
          </div>
          <p className="border-b border-line bg-page px-3 py-2 text-xs text-muted">
            Rights marked <b>Not available</b> exist in the catalogue but are not implemented by the
            backend yet, so they cannot be granted.
          </p>
          <div>
            {groups.map((g) => {
              const ids = g.modules.flatMap((m) => selectable(m).map((r) => r.id));
              const isOpen = openG[g.id] ?? !!filter;
              return (
                <div key={g.id} className="border-b border-line last:border-0">
                  <div className="flex items-center justify-between bg-primary/5 px-3 py-2.5">
                    <Check ids={ids} label={g.name} />
                    <button
                      className="p-1 text-muted"
                      aria-expanded={isOpen}
                      onClick={() => setOpenG({ ...openG, [g.id]: !isOpen })}
                    >
                      <Icon name="chevron-down" size={16} className={isOpen ? 'rotate-180' : ''} />
                    </button>
                  </div>
                  {isOpen &&
                    g.modules.map((m) => (
                      <div key={m.id} className="border-t border-line px-3 py-2 pl-8">
                        <Check
                          ids={selectable(m).map((r) => r.id)}
                          label={m.name}
                          disabled={!selectable(m).length}
                        />
                        <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 pl-6">
                          {m.rights
                            .filter((r) => r.isActive)
                            .map((r) => (
                              <label
                                key={r.id}
                                className={`flex items-center gap-1.5 ${r.isEnforced ? '' : 'opacity-50'}`}
                                title={r.isEnforced ? '' : 'Not implemented in the backend yet'}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!r.isEnforced || locked}
                                  checked={sel.has(r.id)}
                                  onChange={(e) => flip([r.id], e.target.checked)}
                                />
                                {r.name}
                                {!r.isEnforced && (
                                  <span className="text-[10px] text-muted">(Not available)</span>
                                )}
                              </label>
                            ))}
                        </div>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
