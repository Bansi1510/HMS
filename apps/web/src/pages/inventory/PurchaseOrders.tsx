import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Kpi } from '../../components/ui/Charts';
import { Icon } from '../../components/ui/Icon';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  deletePurchaseOrder,
  fetchPurchaseOrder,
  fetchPurchaseOrderRefs,
  fetchPurchaseOrderSummary,
  fetchPurchaseOrders,
  receivePurchaseOrder,
  updatePurchaseOrder,
} from '../../slices/purchaseorder/thunk';
import {
  selectPurchaseOrder,
  selectPurchaseOrderRefs,
  selectPurchaseOrderSummary,
  selectPurchaseOrders,
} from '../../slices/purchaseorder/reducer';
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
import { Bar, PO_STATUSES, invTone, label, qty, today, useHostelPick } from './shared';

const blankLine = { itemId: '', quantity: '', unitCost: '' };
const blank = {
  id: '',
  hostelId: '',
  vendorId: '',
  orderDate: '',
  expectedOn: '',
  notes: '',
  lines: [{ ...blankLine }],
};
const lineTotal = (l: any) => (Number(l.quantity) || 0) * (Number(l.unitCost) || 0);

export default function PurchaseOrders() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [form, setForm] = useState<any>(null);
  const [view, setView] = useState<string | null>(null);
  const [recv, setRecv] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const q = useAppSelector(selectPurchaseOrders);
  const sum = useAppSelector(selectPurchaseOrderSummary);
  const detail = useAppSelector(selectPurchaseOrder);
  const refs = useAppSelector(selectPurchaseOrderRefs);
  useEffect(() => setPage(1), [hostelId, status, search]);
  const refresh = useCallback(() => {
    void dispatch(fetchPurchaseOrders({ hostelId, status, q: search, page, limit: pageSize }));
    void dispatch(fetchPurchaseOrderSummary({ hostelId }));
  }, [dispatch, hostelId, status, search, page, pageSize]);
  useEffect(refresh, [refresh]);
  useEffect(() => {
    if (form?.hostelId) void dispatch(fetchPurchaseOrderRefs(form.hostelId));
  }, [dispatch, form?.hostelId]);
  useEffect(() => {
    if (view) void dispatch(fetchPurchaseOrder(view));
  }, [dispatch, view]);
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
  const setLine = (i: number, k: string, v: string) =>
    setForm((s: any) => ({
      ...s,
      lines: s.lines.map((l: any, j: number) => {
        if (j !== i) return l;
        const next = { ...l, [k]: v };
        if (k === 'itemId' && !l.unitCost) {
          const it = refs.items.find((x: any) => x.id === v);
          if (it) next.unitCost = it.unit_cost;
        }
        return next;
      }),
    }));
  const total = form ? form.lines.reduce((a: number, l: any) => a + lineTotal(l), 0) : 0;
  const valid =
    form &&
    form.hostelId &&
    form.vendorId &&
    form.lines.length > 0 &&
    form.lines.every((l: any) => l.itemId && Number(l.quantity) > 0 && l.unitCost !== '') &&
    new Set(form.lines.map((l: any) => l.itemId)).size === form.lines.length;
  const openEdit = async (r: any) => {
    try {
      const d = await dispatch(fetchPurchaseOrder(r.id)).unwrap();
      setForm({
        id: d.id,
        hostelId: d.hostel_id,
        vendorId: d.vendor_id,
        orderDate: d.order_date || '',
        expectedOn: d.expected_on || '',
        notes: d.notes || '',
        lines: d.lines.map((l: any) => ({
          itemId: l.item_id,
          quantity: qty(l.quantity),
          unitCost: l.unit_cost,
        })),
      });
    } catch (e) {
      toast('error', errMsg(e));
    }
  };
  const save = () => {
    const body = {
      vendorId: form.vendorId,
      orderDate: form.orderDate || undefined,
      expectedOn: form.expectedOn || null,
      notes: form.notes.trim() || null,
      lines: form.lines.map((l: any) => ({
        itemId: l.itemId,
        quantity: l.quantity,
        unitCost: l.unitCost,
      })),
    };
    run(
      dispatch(
        form.id
          ? updatePurchaseOrder({ id: form.id, body })
          : createPurchaseOrder({ ...body, hostelId: form.hostelId }),
      ).unwrap(),
      'Purchase order saved',
      () => setForm(null),
    );
  };
  const by = sum.data?.by_status || {};
  const d = detail.data;
  return (
    <>
      <PageHeader
        title="Purchase Orders"
        trail={['Inventory']}
        actions={
          can('purchase_order.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setForm({
                  ...blank,
                  lines: [{ ...blankLine }],
                  orderDate: today(),
                  hostelId: hostelId || hostels.opts[0]?.value || '',
                })
              }
            >
              New order
            </button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Drafts"
          value={by.draft || 0}
          sub="Not yet approved"
          tone="bg-warning/15 text-warning"
          icon={<Icon name="list" size={22} />}
        />
        <Kpi
          label="Awaiting delivery"
          value={by.approved || 0}
          sub="Approved, not received"
          tone="bg-info/10 text-info"
          icon={<Icon name="check" size={22} />}
        />
        <Kpi
          label="Open value"
          value={inr(sum.data?.open_amount || '0')}
          sub="Draft and approved orders"
          tone="bg-primary/10 text-primary"
          icon={<Icon name="wallet" size={22} />}
        />
        <Kpi
          label="Received"
          value={inr(sum.data?.received_amount || '0')}
          sub={`${by.received || 0} ${by.received === 1 ? 'order' : 'orders'} delivered`}
          tone="bg-success/10 text-success"
          icon={<Icon name="boxes" size={22} />}
        />
      </div>
      <div className="card">
        <Bar>
          {select}
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {PO_STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <input
            className="input max-w-[14rem]"
            placeholder="Search order no…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty
            title="No purchase orders"
            hint={can('purchase_order.add') ? 'Create an order to restock items.' : undefined}
          />
        ) : (
          <Grid
            label="Purchase orders"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    <button className="btn-light btn-sm" onClick={() => setView(r.id)}>
                      View
                    </button>
                    {r.status === 'draft' && can('purchase_order.edit') && (
                      <button className="btn-light btn-sm" onClick={() => void openEdit(r)}>
                        Edit
                      </button>
                    )}
                    {r.status === 'draft' && can('purchase_order.approve') && (
                      <button
                        className="btn-light btn-sm text-success"
                        disabled={busy}
                        onClick={() =>
                          run(dispatch(approvePurchaseOrder(r.id)).unwrap(), 'Order approved')
                        }
                      >
                        Approve
                      </button>
                    )}
                    {r.status === 'approved' && can('purchase_order.edit') && (
                      <button
                        className="btn-light btn-sm text-success"
                        onClick={() => setRecv({ id: r.id, po_no: r.po_no, receivedOn: today() })}
                      >
                        Receive
                      </button>
                    )}
                    {['draft', 'approved'].includes(r.status) && can('purchase_order.cancel') && (
                      <NoteAction
                        danger
                        label="Cancel"
                        title="Cancel purchase order"
                        path={`/purchase-orders/${r.id}/cancel`}
                        onDone={refresh}
                      />
                    )}
                    {['draft', 'cancelled'].includes(r.status) && can('purchase_order.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              {
                key: 'po_no',
                title: 'Order',
                render: (r: any) => <span className="font-mono text-xs">{r.po_no}</span>,
              },
              {
                key: 'vendor_name',
                title: 'Vendor',
                minWidth: 160,
                render: (r: any) => <b>{r.vendor_name}</b>,
              },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              {
                key: 'status',
                title: 'Status',
                render: (r: any) => (
                  <span title={r.cancel_reason || undefined}>
                    <Badge tone={invTone(r.status)}>{label(r.status)}</Badge>
                  </span>
                ),
              },
              { key: 'order_date', title: 'Ordered', render: (r: any) => r.order_date },
              {
                key: 'expected_on',
                title: 'Expected',
                render: (r: any) =>
                  r.received_on || r.expected_on || <span className="text-muted">—</span>,
              },
              {
                key: 'line_count',
                title: 'Lines',
                align: 'right',
                render: (r: any) => r.line_count,
              },
              {
                key: 'total_amount',
                title: 'Total',
                align: 'right',
                render: (r: any) => inr(r.total_amount),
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
        )}
      </div>

      {form && (
        <Modal
          open
          wide
          title={form.id ? 'Edit purchase order' : 'New purchase order'}
          onClose={() => setForm(null)}
          footer={
            <>
              <span className="mr-auto text-sm">
                Total <b>{inr(total.toFixed(2))}</b>
              </span>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button className="btn-primary" disabled={busy || !valid} onClick={save}>
                {busy ? <Spinner /> : 'Save draft'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Order hostel"
                value={form.hostelId}
                disabled={!!form.id}
                onChange={(e) =>
                  setForm({ ...form, hostelId: e.target.value, lines: [{ ...blankLine }] })
                }
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Vendor" required>
              <Select
                className="input"
                aria-label="Order vendor"
                value={form.vendorId}
                onChange={(e) => set('vendorId', e.target.value)}
              >
                <option value="">Choose vendor</option>
                {refs.vendors.map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Order date">
              <input
                className="input"
                type="date"
                value={form.orderDate}
                onChange={(e) => set('orderDate', e.target.value)}
              />
            </Field>
            <Field label="Expected on">
              <input
                className="input"
                type="date"
                value={form.expectedOn}
                onChange={(e) => set('expectedOn', e.target.value)}
              />
            </Field>
          </div>
          <div className="label">Items</div>
          <div className="space-y-2">
            {form.lines.map((l: any, i: number) => (
              <div key={i} className="grid grid-cols-[1fr_7rem_7rem_auto] items-center gap-2">
                <Select
                  className="input"
                  aria-label={`Line ${i + 1} item`}
                  value={l.itemId}
                  onChange={(e) => setLine(i, 'itemId', e.target.value)}
                >
                  <option value="">Choose item</option>
                  {refs.hostelId === form.hostelId &&
                    refs.items.map((it: any) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.unit})
                      </option>
                    ))}
                </Select>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step="0.001"
                  placeholder="Qty"
                  aria-label={`Line ${i + 1} quantity`}
                  value={l.quantity}
                  onChange={(e) => setLine(i, 'quantity', e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Rate ₹"
                  aria-label={`Line ${i + 1} rate`}
                  value={l.unitCost}
                  onChange={(e) => setLine(i, 'unitCost', e.target.value)}
                />
                <button
                  className="btn-light btn-sm btn-icon text-danger"
                  title="Remove line"
                  aria-label="Remove line"
                  disabled={form.lines.length === 1}
                  onClick={() =>
                    setForm({ ...form, lines: form.lines.filter((_: any, j: number) => j !== i) })
                  }
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
          </div>
          <button
            className="btn-light btn-sm mt-2"
            onClick={() => setForm({ ...form, lines: [...form.lines, { ...blankLine }] })}
          >
            <Icon name="plus" size={14} /> Add line
          </button>
          <div className="mt-3" />
          <Field label="Notes">
            <textarea
              className="input min-h-[4rem]"
              maxLength={1000}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
        </Modal>
      )}
      {view && (
        <Modal
          open
          wide
          title={d ? `Order ${d.po_no}` : 'Purchase order'}
          onClose={() => setView(null)}
          footer={
            <button className="btn-light" onClick={() => setView(null)}>
              Close
            </button>
          }
        >
          {!d || detail.status === 'loading' ? (
            <Skeleton />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                <span>
                  <span className="text-muted">Vendor </span>
                  <b>{d.vendor_name}</b>
                </span>
                <span>
                  <span className="text-muted">Hostel </span>
                  {d.hostel_name}
                </span>
                <span>
                  <span className="text-muted">Ordered </span>
                  {d.order_date}
                </span>
                {d.received_on && (
                  <span>
                    <span className="text-muted">Received </span>
                    {d.received_on}
                  </span>
                )}
                <Badge tone={invTone(d.status)}>{label(d.status)}</Badge>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase text-muted">
                    <th className="py-1.5">Item</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Rate</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {d.lines.map((l: any) => (
                    <tr key={l.id} className="border-b border-line">
                      <td className="py-1.5">
                        <b>{l.item_name}</b>
                        <span className="ml-2 font-mono text-xs text-muted">{l.item_code}</span>
                      </td>
                      <td className="text-right">
                        {qty(l.quantity)} {l.unit}
                      </td>
                      <td className="text-right">{inr(l.unit_cost)}</td>
                      <td className="text-right">{inr(l.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3} className="py-2 text-right font-semibold">
                      Total
                    </td>
                    <td className="text-right font-semibold">{inr(d.total_amount)}</td>
                  </tr>
                </tfoot>
              </table>
              {d.notes && <p className="mt-2 text-sm text-muted">{d.notes}</p>}
              {d.cancel_reason && (
                <p className="mt-2 text-sm text-danger">Cancelled: {d.cancel_reason}</p>
              )}
            </>
          )}
        </Modal>
      )}
      {recv && (
        <Modal
          open
          title={`Receive ${recv.po_no}`}
          onClose={() => setRecv(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setRecv(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() =>
                  run(
                    dispatch(
                      receivePurchaseOrder({ id: recv.id, body: { receivedOn: recv.receivedOn } }),
                    ).unwrap(),
                    'Stock received',
                    () => setRecv(null),
                  )
                }
              >
                {busy ? <Spinner /> : 'Receive stock'}
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-muted">
            Every line is booked as stock in. The order is frozen afterwards; a wrong receipt is
            corrected with a reversal in the stock ledger.
          </p>
          <Field label="Received on" required>
            <input
              className="input"
              type="date"
              max={today()}
              value={recv.receivedOn}
              onChange={(e) => setRecv({ ...recv, receivedOn: e.target.value })}
            />
          </Field>
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.po_no ?? '') } : null}
        entity={'purchase_order'}
        singular={'purchase order'}
        onDelete={(id) => dispatch(deletePurchaseOrder(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Order deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
