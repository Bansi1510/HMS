import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchMenuOrder, saveMenuOrder } from '../../slices/menuOrder/thunk';
import { selectMenuOrder } from '../../slices/menuOrder/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon, iconNames } from '../../components/ui/Icon';

interface MNode {
  id: string;
  code: string;
  name: string;
  icon?: string;
  sortOrder: number;
  isActive: boolean;
}
interface MGroup extends MNode {
  modules: MNode[];
}

// Menu Order: reorder, relabel, re-icon and show/hide menu items for THIS organization. Hiding is cosmetic only —
// permissions are unchanged and still enforced by the API.
export default function MenuOrder() {
  const { can, reloadMe } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectMenuOrder);
  useEffect(() => {
    void dispatch(fetchMenuOrder());
  }, [dispatch]);
  const [tree, setTree] = useState<MGroup[]>([]);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (q.data.length) {
      setTree(JSON.parse(JSON.stringify(q.data)));
      setDirty(false);
    }
  }, [q.data]);
  const edit = can('menu_order.edit');
  const upd = (gi: number, mi: number | null, patch: Partial<MNode>) => {
    setTree((t) =>
      t.map((g, i) =>
        i !== gi
          ? g
          : mi === null
            ? { ...g, ...patch }
            : { ...g, modules: g.modules.map((m, j) => (j === mi ? { ...m, ...patch } : m)) },
      ),
    );
    setDirty(true);
  };
  const swap = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const c = [...arr];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  };
  const save = useAction();
  const doSave = () => {
    {
      const items: any[] = [];
      tree.forEach((g, gi) => {
        items.push({
          nodeType: 'group',
          nodeId: g.id,
          label: g.name,
          icon: g.icon || undefined,
          sortOrder: (gi + 1) * 10,
          isActive: g.isActive,
        });
        g.modules.forEach((m, mi) =>
          items.push({
            nodeType: 'module',
            nodeId: m.id,
            label: m.name,
            icon: m.icon || undefined,
            sortOrder: (mi + 1) * 10,
            isActive: m.isActive,
          }),
        );
      });
      save.run(saveMenuOrder(items), () => {
        toast('success', 'Menu updated');
        void dispatch(fetchMenuOrder());
        void reloadMe();
      });
    }
  };
  return (
    <>
      <PageHeader
        title="Menu Order"
        trail={['Administration']}
        actions={
          edit && (
            <button className="btn-primary" disabled={!dirty || save.pending} onClick={doSave}>
              {save.pending ? 'Saving…' : 'Save menu'}
            </button>
          )
        }
      />
      <div className="card">
        {firstLoad(q, q.data.length > 0) ? (
          <Skeleton rows={8} />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} />
        ) : (
          tree.map((g, gi) => (
            <div key={g.id} className="border-b border-line last:border-0">
              <Row
                node={g}
                head
                disabled={!edit}
                onChange={(p) => upd(gi, null, p)}
                onUp={() => {
                  setTree(swap(tree, gi, -1));
                  setDirty(true);
                }}
                onDown={() => {
                  setTree(swap(tree, gi, 1));
                  setDirty(true);
                }}
              />
              {g.modules.map((m, mi) => (
                <Row
                  key={m.id}
                  node={m}
                  disabled={!edit}
                  onChange={(p) => upd(gi, mi, p)}
                  onUp={() => {
                    setTree(
                      tree.map((x, i) =>
                        i === gi ? { ...x, modules: swap(x.modules, mi, -1) } : x,
                      ),
                    );
                    setDirty(true);
                  }}
                  onDown={() => {
                    setTree(
                      tree.map((x, i) =>
                        i === gi ? { ...x, modules: swap(x.modules, mi, 1) } : x,
                      ),
                    );
                    setDirty(true);
                  }}
                />
              ))}
            </div>
          ))
        )}
      </div>
    </>
  );
}
function Row({
  node,
  head,
  disabled,
  onChange,
  onUp,
  onDown,
}: {
  node: MNode;
  head?: boolean;
  disabled: boolean;
  onChange: (p: Partial<MNode>) => void;
  onUp: () => void;
  onDown: () => void;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 px-3 py-2 ${head ? 'bg-primary/5' : 'pl-10'}`}
    >
      <Icon name={node.icon} size={16} className="text-muted" />
      <input
        className="input w-56"
        aria-label={`Label for ${node.code}`}
        value={node.name}
        disabled={disabled}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <select
        className="input w-40"
        aria-label={`Icon for ${node.code}`}
        value={node.icon || ''}
        disabled={disabled}
        onChange={(e) => onChange({ icon: e.target.value })}
      >
        <option value="">Default icon</option>
        {iconNames.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      {head && <Badge tone="info">Group</Badge>}
      <label className="ml-auto flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          disabled={disabled}
          checked={node.isActive}
          onChange={(e) => onChange({ isActive: e.target.checked })}
        />
        Visible
      </label>
      <button className="btn-light btn-sm" disabled={disabled} aria-label="Move up" onClick={onUp}>
        <Icon name="up" size={13} />
      </button>
      <button
        className="btn-light btn-sm"
        disabled={disabled}
        aria-label="Move down"
        onClick={onDown}
      >
        <Icon name="down" size={13} />
      </button>
    </div>
  );
}
