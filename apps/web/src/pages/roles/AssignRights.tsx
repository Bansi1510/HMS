import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, ErrorState, PageHeader, Skeleton, errMsg } from '../../components/ui/Common';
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
  const qc = useQueryClient();
  const { reloadMe } = useAuth();
  const tree = useQuery({ queryKey: ['catalogue'], queryFn: () => api<Grp[]>('/rbac/catalogue') });
  const role = useQuery({ queryKey: ['role', id], queryFn: () => api<any>(`/rbac/roles/${id}`) });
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
  const save = useMutation({
    mutationFn: () =>
      api(`/rbac/roles/${id}/permissions`, { method: 'PUT', body: { rightIds: [...sel] } }),
    onSuccess: () => {
      toast('success', 'Permissions saved');
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ['roles'] });
      void qc.invalidateQueries({ queryKey: ['role', id] });
      void reloadMe();
    },
    onError: (e) => toast('error', errMsg(e)),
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
      {tree.isLoading || role.isLoading ? (
        <div className="card">
          <Skeleton rows={8} />
        </div>
      ) : tree.isError || role.isError ? (
        <div className="card">
          <ErrorState error={tree.error || role.error} />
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
                disabled={!dirty || save.isPending || locked}
                onClick={() => save.mutate()}
              >
                {save.isPending ? 'Saving…' : 'Save permissions'}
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
