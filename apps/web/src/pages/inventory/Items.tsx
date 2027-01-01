import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Kpi } from '../../components/ui/Charts';
import { Icon } from '../../components/ui/Icon';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createItem,
  deleteItem,
  fetchItems,
  fetchItemsSummary,
  fetchMovements,
  moveStock,
  updateItem,
} from '../../slices/inventory/thunk';
import { selectItems, selectItemsSummary, selectMovements } from '../../slices/inventory/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { NoteAction, inr } from '../finance/shared';
import {
  Bar,
  ITEM_CATEGORIES,
  cap,
  invTone,
  label,
  qty,
  today,
  useHostelPick,
  when,
} from './shared';

const blankItem = {
  id: '',
  hostelId: '',
  code: '',
  name: '',
  category: 'other',
  unit: 'pcs',
  minStock: '0',
  unitCost: '0',
  openingStock: '',
  isActive: true,
};
const blankMove = {
  item: null as any,
  type: 'in',
  quantity: '',
  newStock: '',
  unitCost: '',
  reference: '',
  reason: '',
  movedOn: '',
};

export default function Items() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [tab, setTab] = useState<'items' | 'ledger'>('items');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [low, setLow] = useState(false);
  const [moveType, setMoveType] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [form, setForm] = useState<any>(null);
  const [move, setMove] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const items = useAppSelector(selectItems);
  const moves = useAppSelector(selectMovements);
  const sum = useAppSelector(selectItemsSummary);
  useEffect(() => setPage(1), [hostelId, category, search, low, moveType, tab]);
  const refresh = useCallback(() => {
    if (tab === 'items')
      void dispatch(
        fetchItems({
          hostelId,
          category,
          q: search,
          lowStock: low ? 1 : undefined,
          active: 1,
          page,
          limit: pageSize,
        }),
      );
    else void dispatch(fetchMovements({ hostelId, type: moveType, page, limit: pageSize }));
    void dispatch(fetchItemsSummary({ hostelId }));
  }, [dispatch, tab, hostelId, category, search, low, moveType, page, pageSize]);
  useEffect(refresh, [refresh]);
  const run = (p: Promise<any>, ok: string, after?: () => void) => {
    setBusy(true);
    p.then(() => {
      toast('success', ok);
      after?.();
      refresh();
    })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  const set = (k: string, v: any) => setForm((s: any) => ({ ...s, [k]: v }));
  const setM = (k: string, v: any) => setMove((s: any) => ({ ...s, [k]: v }));
  const saveItem = () => {
    const body: Record<string, unknown> = {
      name: form.name.trim(),
      category: form.category,
      unit: form.unit.trim() || 'pcs',
      minStock: form.minStock || '0',
      unitCost: form.unitCost || '0',
    };
    run(
      dispatch(
        form.id
          ? updateItem({ id: form.id, body })
          : createItem({
              ...body,
              hostelId: form.hostelId,
              ...(form.code.trim() ? { code: form.code.trim() } : {}),
              ...(form.openingStock ? { openingStock: form.openingStock } : {}),
            }),
      ).unwrap(),
      'Item saved',
      () => setForm(null),
    );
  };
  const saveMove = () => {
    const common = {
      reference: move.reference.trim() || null,
      reason: move.reason.trim() || null,
      ...(move.movedOn ? { movedOn: move.movedOn } : {}),
    };
    const body =
      move.type === 'adjust'
        ? { type: 'adjust', newStock: move.newStock, ...common, reason: move.reason.trim() }
        : move.type === 'in'
          ? {
              type: 'in',
              quantity: move.quantity,
              ...(move.unitCost !== '' ? { unitCost: move.unitCost } : {}),
              ...common,
            }
          : { type: 'out', quantity: move.quantity, ...common };
    run(dispatch(moveStock({ id: move.item.id, body })).unwrap(), 'Stock updated', () =>
      setMove(null),
    );
  };
  const by = sum.data || {};
  const reversed = new Set(
    (moves.data.rows || []).map((m: any) => m.reverses_movement_id).filter(Boolean),
  );
  const moveValid =
    move &&
    (move.type === 'adjust'
      ? move.newStock !== '' && move.reason.trim().length >= 3
      : Number(move.quantity) > 0);
  return (
    <>
      <PageHeader
        title="Items & Stock"
        trail={['Inventory']}
        actions={
          can('inventory_item.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setForm({ ...blankItem, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              New item
            </button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Active items"
          value={by.active ?? 0}
          sub={`${by.total ?? 0} in total`}
          tone="bg-primary/10 text-primary"
          icon={<Icon name="boxes" size={22} />}
        />
        <Kpi
          label="Low stock"
          value={by.low_stock ?? 0}
          sub="At or below the minimum"
          tone="bg-warning/15 text-warning"
          icon={<Icon name="alert" size={22} />}
        />
        <Kpi
          label="Out of stock"
          value={by.out_of_stock ?? 0}
          sub="Nothing left"
          tone="bg-danger/10 text-danger"
          icon={<Icon name="x" size={22} />}
        />
        <Kpi
          label="Stock value"
          value={inr(by.stock_value || '0')}
          sub="At latest unit cost"
          tone="bg-success/10 text-success"
          icon={<Icon name="wallet" size={22} />}
        />
      </div>
      <div className="card">
        <Bar>
          <button
            className={tab === 'items' ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
            onClick={() => setTab('items')}
          >
            Items
          </button>
          <button
            className={tab === 'ledger' ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
            onClick={() => setTab('ledger')}
          >
            Stock ledger
          </button>
          {select}
          {tab === 'items' ? (
            <>
              <Select
                className="input max-w-[11rem]"
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">All categories</option>
                {ITEM_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
              <input
                className="input max-w-[14rem]"
                placeholder="Search code or name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} />
                Low stock only
              </label>
            </>
          ) : (
            <Select
              className="input max-w-[11rem]"
              aria-label="Movement type"
              value={moveType}
              onChange={(e) => setMoveType(e.target.value)}
            >
              <option value="">All movements</option>
              {['in', 'out', 'adjust', 'reversal'].map((s) => (
                <option key={s} value={s}>
                  {cap(s)}
                </option>
              ))}
            </Select>
          )}
        </Bar>
        {tab === 'items' ? (
          items.status === 'idle' || (items.status === 'loading' && !items.data.rows.length) ? (
            <Skeleton />
          ) : items.status === 'error' ? (
            <ErrorState error={items.error} retry={refresh} />
          ) : !items.data.rows.length ? (
            <Empty
              title="No items"
              hint={can('inventory_item.add') ? 'Add the first stock item.' : undefined}
            />
          ) : (
            <Grid
              label="Inventory items"
              rows={items.data.rows}
              columns={[
                {
                  key: '_a',
                  title: 'Actions',
                  sortable: false,
                  render: (r: any) => (
                    <div className="flex gap-1">
                      {can('inventory_item.add') && (
                        <button
                          className="btn-light btn-sm text-success"
                          onClick={() => setMove({ ...blankMove, item: r, type: 'in' })}
                        >
                          Stock in
                        </button>
                      )}
                      {can('inventory_item.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() => setMove({ ...blankMove, item: r, type: 'out' })}
                        >
                          Stock out
                        </button>
                      )}
                      {can('inventory_item.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() =>
                            setMove({
                              ...blankMove,
                              item: r,
                              type: 'adjust',
                              newStock: qty(r.current_stock),
                            })
                          }
                        >
                          Adjust
                        </button>
                      )}
                      {can('inventory_item.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() =>
                            setForm({
                              ...blankItem,
                              id: r.id,
                              hostelId: r.hostel_id,
                              code: r.code,
                              name: r.name,
                              category: r.category,
                              unit: r.unit,
                              minStock: qty(r.min_stock),
                              unitCost: r.unit_cost,
                            })
                          }
                        >
                          Edit
                        </button>
                      )}
                      {can('inventory_item.delete') && (
                        <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                          Delete
                        </button>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'code',
                  title: 'Code',
                  render: (r: any) => <span className="font-mono text-xs">{r.code}</span>,
                },
                {
                  key: 'name',
                  title: 'Item',
                  minWidth: 180,
                  render: (r: any) => (
                    <span>
                      <b>{r.name}</b>
                      <span className="block text-xs text-muted">{cap(r.category)}</span>
                    </span>
                  ),
                },
                { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
                {
                  key: 'current_stock',
                  title: 'In stock',
                  align: 'right',
                  dataType: 'number',
                  render: (r: any) => (
                    <span className={r.is_low ? 'font-semibold text-danger' : ''}>
                      {qty(r.current_stock)} {r.unit}
                    </span>
                  ),
                },
                {
                  key: 'is_low',
                  title: 'Level',
                  render: (r: any) =>
                    Number(r.current_stock) === 0 ? (
                      <Badge tone="danger">Out</Badge>
                    ) : r.is_low ? (
                      <Badge tone="warning">Low</Badge>
                    ) : (
                      <Badge tone="success">OK</Badge>
                    ),
                },
                {
                  key: 'min_stock',
                  title: 'Minimum',
                  align: 'right',
                  dataType: 'number',
                  render: (r: any) => qty(r.min_stock),
                },
                {
                  key: 'unit_cost',
                  title: 'Unit cost',
                  align: 'right',
                  render: (r: any) => inr(r.unit_cost),
                },
                {
                  key: 'stock_value',
                  title: 'Value',
                  align: 'right',
                  render: (r: any) => inr(r.stock_value),
                },
              ]}
              paging={{
                onLimit: setPageSize,
                page: items.data.meta!.page,
                limit: items.data.meta!.limit,
                total: items.data.meta!.total,
                onPage: setPage,
              }}
            />
          )
        ) : moves.status === 'idle' || (moves.status === 'loading' && !moves.data.rows.length) ? (
          <Skeleton />
        ) : moves.status === 'error' ? (
          <ErrorState error={moves.error} retry={refresh} />
        ) : !moves.data.rows.length ? (
          <Empty title="No stock movements yet" />
        ) : (
          <Grid
            label="Stock ledger"
            rows={moves.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) =>
                  r.type !== 'reversal' && !reversed.has(r.id) && can('inventory_item.delete') ? (
                    <NoteAction
                      danger
                      label="Reverse"
                      title="Reverse stock movement"
                      path={`/inventory/movements/${r.id}/reverse`}
                      onDone={refresh}
                    />
                  ) : null,
              },
              { key: 'moved_on', title: 'Date', render: (r: any) => r.moved_on },
              {
                key: 'item_name',
                title: 'Item',
                minWidth: 180,
                render: (r: any) => (
                  <span>
                    <b>{r.item_name}</b>
                    <span className="block font-mono text-xs text-muted">{r.item_code}</span>
                  </span>
                ),
              },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              {
                key: 'type',
                title: 'Type',
                render: (r: any) => <Badge tone={invTone(r.type)}>{label(r.type)}</Badge>,
              },
              {
                key: 'quantity',
                title: 'Quantity',
                align: 'right',
                dataType: 'number',
                render: (r: any) => (
                  <span className={Number(r.quantity) < 0 ? 'text-danger' : 'text-success'}>
                    {Number(r.quantity) > 0 ? '+' : ''}
                    {qty(r.quantity)} {r.unit}
                  </span>
                ),
              },
              {
                key: 'balance_after',
                title: 'Balance',
                align: 'right',
                dataType: 'number',
                render: (r: any) => `${qty(r.balance_after)} ${r.unit}`,
              },
              {
                key: 'unit_cost',
                title: 'Unit cost',
                align: 'right',
                render: (r: any) => inr(r.unit_cost),
              },
              {
                key: 'reference',
                title: 'Reference',
                render: (r: any) => r.reference || <span className="text-muted">—</span>,
              },
              {
                key: 'reason',
                title: 'Reason',
                minWidth: 160,
                render: (r: any) => r.reason || <span className="text-muted">—</span>,
              },
              { key: 'created_at', title: 'Recorded', render: (r: any) => when(r.created_at) },
            ]}
            paging={{
              onLimit: setPageSize,
              page: moves.data.meta!.page,
              limit: moves.data.meta!.limit,
              total: moves.data.meta!.total,
              onPage: setPage,
            }}
          />
        )}
      </div>

      {form && (
        <Modal
          open
          wide
          title={form.id ? 'Edit item' : 'New item'}
          onClose={() => setForm(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || !form.hostelId || form.name.trim().length < 2}
                onClick={saveItem}
              >
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Item hostel"
                value={form.hostelId}
                disabled={!!form.id}
                onChange={(e) => set('hostelId', e.target.value)}
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={form.id ? 'Code' : 'Code (empty = generated)'}>
              <input
                className="input"
                maxLength={30}
                disabled={!!form.id}
                value={form.code}
                onChange={(e) => set('code', e.target.value)}
              />
            </Field>
            <Field label="Name" required>
              <input
                className="input"
                maxLength={120}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </Field>
            <Field label="Category" required>
              <Select
                className="input"
                aria-label="Item category"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                {ITEM_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Unit" required>
              <input
                className="input"
                maxLength={16}
                placeholder="kg, ltr, pcs…"
                value={form.unit}
                onChange={(e) => set('unit', e.target.value)}
              />
            </Field>
            <Field label="Minimum stock (low-stock alert level)">
              <input
                className="input"
                type="number"
                min={0}
                step="0.001"
                value={form.minStock}
                onChange={(e) => set('minStock', e.target.value)}
              />
            </Field>
            <Field label="Unit cost (₹)">
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                value={form.unitCost}
                onChange={(e) => set('unitCost', e.target.value)}
              />
            </Field>
            {!form.id && (
              <Field label="Opening stock (recorded as the first ledger entry)">
                <input
                  className="input"
                  type="number"
                  min={0}
                  step="0.001"
                  value={form.openingStock}
                  onChange={(e) => set('openingStock', e.target.value)}
                />
              </Field>
            )}
          </div>
        </Modal>
      )}
      {move && (
        <Modal
          open
          title={`${move.type === 'in' ? 'Stock in' : move.type === 'out' ? 'Stock out' : 'Stock count'}: ${move.item.name}`}
          onClose={() => setMove(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setMove(null)}>
                Close
              </button>
              <button className="btn-primary" disabled={busy || !moveValid} onClick={saveMove}>
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-muted">
            In stock now: <b>{qty(move.item.current_stock)}</b> {move.item.unit}. Every change is
            written to the stock ledger and cannot be edited, only reversed.
          </p>
          <Field label="Type">
            <Select
              className="input"
              aria-label="Movement kind"
              value={move.type}
              onChange={(e) => setM('type', e.target.value)}
            >
              {can('inventory_item.add') && <option value="in">Stock in (received)</option>}
              {can('inventory_item.edit') && <option value="out">Stock out (issued)</option>}
              {can('inventory_item.edit') && (
                <option value="adjust">Stock count (set exact)</option>
              )}
            </Select>
          </Field>
          {move.type === 'adjust' ? (
            <Field label={`Counted stock (${move.item.unit})`} required>
              <input
                className="input"
                type="number"
                min={0}
                step="0.001"
                aria-label="Counted stock"
                value={move.newStock}
                onChange={(e) => setM('newStock', e.target.value)}
              />
            </Field>
          ) : (
            <Field label={`Quantity (${move.item.unit})`} required>
              <input
                className="input"
                type="number"
                min={0}
                step="0.001"
                aria-label="Quantity"
                value={move.quantity}
                onChange={(e) => setM('quantity', e.target.value)}
              />
            </Field>
          )}
          {move.type === 'in' && (
            <Field label="Unit cost (₹) (empty keeps the current cost)">
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                value={move.unitCost}
                onChange={(e) => setM('unitCost', e.target.value)}
              />
            </Field>
          )}
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Date">
              <input
                className="input"
                type="date"
                max={today()}
                value={move.movedOn}
                onChange={(e) => setM('movedOn', e.target.value)}
              />
            </Field>
            <Field label="Reference">
              <input
                className="input"
                maxLength={80}
                placeholder="Bill / note no."
                value={move.reference}
                onChange={(e) => setM('reference', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Reason" required={move.type === 'adjust'}>
            <input
              className="input"
              maxLength={300}
              value={move.reason}
              onChange={(e) => setM('reason', e.target.value)}
            />
          </Field>
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.name ?? '') } : null}
        entity={'inventory_item'}
        singular={'item'}
        onDelete={(id) => dispatch(deleteItem(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Item deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
