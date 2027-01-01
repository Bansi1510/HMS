import { useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchMenuOrder, saveMenuOrder } from '../../slices/menuOrder/thunk';
import { selectMenuOrder } from '../../slices/menuOrder/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { IconPicker } from '../../components/ui/IconPicker';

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
  const [openG, setOpenG] = useState<Record<string, boolean>>({}); // groups start collapsed
  const toggle = (id: string) => setOpenG((o) => ({ ...o, [id]: !o[id] }));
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
  const move = <T,>(arr: T[], from: number, to: number) => {
    if (from === to || to < 0 || to >= arr.length) return arr;
    const c = [...arr];
    const [x] = c.splice(from, 1);
    c.splice(to, 0, x);
    return c;
  };
  // drag & drop (groups among groups, modules inside their own group)
  type Pos = { gi: number; mi?: number };
  const [drag, setDrag] = useState<Pos | null>(null);
  const [over, setOver] = useState<(Pos & { after: boolean }) | null>(null);
  // groups only drop among groups; a module only drops inside its own group
  const canDrop = (t: Pos) =>
    !!drag && (drag.mi === undefined ? t.mi === undefined : t.mi !== undefined && t.gi === drag.gi);
  const drop = () => {
    if (!drag || !over || !canDrop(over)) return;
    const mod = drag.mi !== undefined;
    const from = mod ? drag.mi! : drag.gi;
    let to = (mod ? over.mi! : over.gi) + (over.after ? 1 : 0);
    if (from < to) to -= 1;
    if (from === to) return;
    setTree((t) =>
      mod
        ? t.map((g, i) => (i === drag.gi ? { ...g, modules: move(g.modules, from, to) } : g))
        : move(t, from, to),
    );
    setDirty(true);
  };
  const endDrag = () => {
    setDrag(null);
    setOver(null);
  };
  const dragProps = (p: Pos) => ({
    dragging: !!drag && drag.gi === p.gi && drag.mi === p.mi,
    indicator:
      over && over.gi === p.gi && over.mi === p.mi && canDrop(over)
        ? ((over.after ? 'after' : 'before') as 'after' | 'before')
        : null,
    onDragStart: () => setDrag(p),
    onDragOver: (e: React.DragEvent) => {
      if (!drag || !canDrop(p)) return;
      e.preventDefault();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setOver({ ...p, after: e.clientY > r.top + r.height / 2 });
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop();
      endDrag();
    },
    onDragEnd: endDrag,
    onKeyMove: (d: number) => {
      setTree((t) =>
        p.mi === undefined
          ? move(t, p.gi, p.gi + d)
          : t.map((g, i) =>
              i === p.gi ? { ...g, modules: move(g.modules, p.mi!, p.mi! + d) } : g,
            ),
      );
      setDirty(true);
    },
  });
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
                open={!!openG[g.id]}
                count={g.modules.length}
                onToggle={() => toggle(g.id)}
                disabled={!edit}
                onChange={(p) => upd(gi, null, p)}
                {...dragProps({ gi })}
              />
              {openG[g.id] &&
                g.modules.map((m, mi) => (
                  <Row
                    key={m.id}
                    node={m}
                    disabled={!edit}
                    onChange={(p) => upd(gi, mi, p)}
                    {...dragProps({ gi, mi })}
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
  open,
  count,
  onToggle,
  disabled,
  onChange,
  dragging,
  indicator,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onKeyMove,
}: {
  node: MNode;
  head?: boolean;
  open?: boolean;
  count?: number;
  onToggle?: () => void;
  disabled: boolean;
  onChange: (p: Partial<MNode>) => void;
  dragging: boolean;
  indicator: 'before' | 'after' | null;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onKeyMove: (d: number) => void;
}) {
  const [armed, setArmed] = useState(false); // only the grip starts a drag, so typing in the fields never drags
  return (
    <div
      draggable={armed && !disabled}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', node.code);
        onDragStart();
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={() => {
        setArmed(false);
        onDragEnd();
      }}
      className={`relative flex flex-wrap items-center gap-2 px-3 py-2 transition ${
        head ? 'bg-primary/5' : 'pl-10'
      } ${dragging ? 'opacity-40' : ''}`}
    >
      {indicator && (
        <span
          className={`pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded bg-primary ${
            indicator === 'before' ? 'top-0' : 'bottom-0'
          }`}
        />
      )}
      <button
        type="button"
        disabled={disabled}
        aria-label={`Move ${node.name} (drag, or use the up / down arrow keys)`}
        title="Drag to reorder"
        onMouseDown={() => setArmed(true)}
        onMouseUp={() => setArmed(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onKeyMove(e.key === 'ArrowUp' ? -1 : 1);
          }
        }}
        className="grid h-7 w-6 shrink-0 cursor-grab place-items-center rounded text-muted hover:bg-primary/10 hover:text-primary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Icon name="lucide:grip-vertical" size={16} />
      </button>
      {head && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
          className="grid h-7 w-7 shrink-0 place-items-center rounded text-muted transition hover:bg-primary/10 hover:text-primary"
        >
          <Icon
            name="chevron-down"
            size={16}
            className={`transition-transform ${open ? '' : '-rotate-90'}`}
          />
        </button>
      )}
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-primary/10 text-primary">
        <Icon name={node.icon} size={16} />
      </span>
      <input
        className="input w-56"
        aria-label={`Label for ${node.code}`}
        value={node.name}
        disabled={disabled}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <IconPicker
        compact
        value={node.icon || ''}
        disabled={disabled}
        onChange={(icon) => onChange({ icon })}
      />
      {head && (
        <Badge tone="info">
          Group · {count} {count === 1 ? 'module' : 'modules'}
        </Badge>
      )}
      <label className="ml-auto flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          disabled={disabled}
          checked={node.isActive}
          onChange={(e) => onChange({ isActive: e.target.checked })}
        />
        Visible
      </label>
    </div>
  );
}
