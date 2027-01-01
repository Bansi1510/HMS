import { apiThunk } from '../../store/helpers';
import { purchaseOrderService } from '../../service/purchaseorder.service';

type Q = Record<string, unknown>;
export const fetchPurchaseOrders = apiThunk('purchaseorder/fetchAll', (q: Q) =>
  purchaseOrderService.list(q),
);
export const fetchPurchaseOrderSummary = apiThunk('purchaseorder/summary', (q: Q) =>
  purchaseOrderService.summary(q),
);
export const fetchPurchaseOrder = apiThunk('purchaseorder/get', (id: string) =>
  purchaseOrderService.get(id),
);
export const fetchPurchaseOrderRefs = apiThunk('purchaseorder/refs', async (hostelId: string) => {
  const [vendors, items] = await Promise.all([
    purchaseOrderService.vendors(),
    hostelId ? purchaseOrderService.items(hostelId) : Promise.resolve({ rows: [] }),
  ]);
  return { hostelId, vendors: vendors.rows, items: items.rows };
});
export const createPurchaseOrder = apiThunk('purchaseorder/create', (body: Q) =>
  purchaseOrderService.create(body),
);
export const updatePurchaseOrder = apiThunk('purchaseorder/update', (a: { id: string; body: Q }) =>
  purchaseOrderService.update(a),
);
export const approvePurchaseOrder = apiThunk('purchaseorder/approve', (id: string) =>
  purchaseOrderService.approve(id),
);
export const receivePurchaseOrder = apiThunk(
  'purchaseorder/receive',
  (a: { id: string; body: Q }) => purchaseOrderService.receive(a),
);
export const deletePurchaseOrder = apiThunk('purchaseorder/delete', (id: string) =>
  purchaseOrderService.remove(id),
);
