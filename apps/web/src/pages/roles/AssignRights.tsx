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
  icon?: string;
  rights: Right[];
}
interface Grp {
  id: string;
  code: string;
  name: string;
  icon?: string;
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
    strong,
  }: {
    ids: string[];
    label: string;
    disabled?: boolean;
    strong?: boolean;
  }) => {
    const s = state(ids);
    return (
      <label
        className={`flex cursor-pointer items-center gap-2.5 ${strong ? 'font-semibold text-heading' : 'font-medium'} ${
          disabled || locked || !ids.length ? 'cursor-not-allowed opacity-60' : ''
        }`}
      >
        <input
          type="checkbox"
          className="h-4 w-4 accent-[rgb(var(--primary))]"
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
  const allIds = (tree.data || []).flatMap((g) =>
    g.modules.flatMap((m) => selectable(m).map((r) => r.id)),
  );
  const granted = allIds.filter((x) => sel.has(x)).length;
  const pct = allIds.length ? Math.round((granted / allIds.length) * 100) : 0;
  const setAll = (open: boolean) => setOpenG(Object.fromEntries(groups.map((g) => [g.id, open])));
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
        <>
          <div className="card sticky top-[72px] z-10 mb-4 p-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon name="lucide:shield-check" size={22} />
              </div>
              <div className="min-w-[12rem] flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-heading">{role.data.name}</span>
                  {locked && <Badge tone="warning">Full access — managed by the system</Badge>}
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="h-1.5 w-48 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${locked ? 100 : pct}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted">
                    {locked ? 'All rights' : `${granted} of ${allIds.length} rights granted`}
                  </span>
                </div>
              </div>
              <input
                className="input w-56"
                placeholder="Filter modules…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                aria-label="Filter modules"
              />
              <div className="flex gap-1">
                <button className="btn-light btn-sm" onClick={() => setAll(true)}>
                  Expand all
                </button>
                <button className="btn-light btn-sm" onClick={() => setAll(false)}>
                  Collapse all
                </button>
              </div>
              <button
                className="btn-primary"
                disabled={!dirty || save.pending || locked}
                onClick={doSave}
              >
                {save.pending ? 'Saving…' : 'Save permissions'}
              </button>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Icon name="lucide:lock" size={12} />
              Rights marked <b>Not available</b> exist in the catalogue but are not implemented by
              the backend yet, so they cannot be granted.
            </p>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {groups.map((g) => {
              const ids = g.modules.flatMap((m) => selectable(m).map((r) => r.id));
              const on = ids.filter((x) => sel.has(x)).length;
              const isOpen = openG[g.id] ?? !!filter; // collapsed until the group is clicked (a filter opens matches)
              return (
                <div key={g.id} className="card overflow-hidden">
                  <div
                    className={`flex cursor-pointer items-center gap-3 bg-primary/5 px-4 py-3 transition hover:bg-primary/10 ${isOpen ? 'border-b border-line' : ''}`}
                    onClick={() => setOpenG({ ...openG, [g.id]: !isOpen })}
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Icon name={g.icon} size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <span onClick={(e) => e.stopPropagation()} className="inline-block">
                        <Check ids={ids} label={g.name} strong />
                      </span>
                      <div className="pl-[26px] text-[11px] text-muted">
                        {g.modules.length} {g.modules.length === 1 ? 'module' : 'modules'} · {on}/
                        {ids.length} rights
                      </div>
                    </div>
                    <button
                      className="grid h-8 w-8 place-items-center rounded text-muted hover:bg-primary/10 hover:text-primary"
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${g.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenG({ ...openG, [g.id]: !isOpen });
                      }}
                    >
                      <Icon
                        name="chevron-down"
                        size={16}
                        className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                  {isOpen && (
                    <div className="divide-y divide-line">
                      {g.modules.map((m) => (
                        <div key={m.id} className="px-4 py-3">
                          <Check
                            ids={selectable(m).map((r) => r.id)}
                            label={m.name}
                            disabled={!selectable(m).length}
                          />
                          <div className="mt-2 flex flex-wrap gap-1.5 pl-[26px]">
                            {m.rights
                              .filter((r) => r.isActive)
                              .map((r) => {
                                const checked = sel.has(r.id);
                                const off = !r.isEnforced || !!locked;
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    disabled={off}
                                    aria-pressed={checked}
                                    onClick={() => flip([r.id], !checked)}
                                    title={r.isEnforced ? '' : 'Not implemented in the backend yet'}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                                      !r.isEnforced
                                        ? 'cursor-not-allowed border-dashed border-line text-muted opacity-60'
                                        : checked
                                          ? 'border-primary bg-primary text-white shadow-sm'
                                          : 'border-line bg-card text-ink hover:border-primary hover:text-primary'
                                    } ${locked && r.isEnforced ? 'cursor-not-allowed' : ''}`}
                                  >
                                    {!r.isEnforced ? (
                                      <Icon name="lucide:lock" size={11} />
                                    ) : checked ? (
                                      <Icon name="check" size={12} />
                                    ) : null}
                                    {r.name}
                                    {!r.isEnforced && (
                                      <span className="text-[10px]">(Not available)</span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
