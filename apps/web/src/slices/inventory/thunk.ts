import { apiThunk } from '../../store/helpers';
import { inventoryService } from '../../service/inventory.service';

type Q = Record<string, unknown>;
export const fetchItems = apiThunk('inventory/fetchItems', (q: Q) => inventoryService.list(q));
export const fetchItemsSummary = apiThunk('inventory/summary', (q: Q) =>
  inventoryService.summary(q),
);
export const fetchMovements = apiThunk('inventory/fetchMovements', (q: Q) =>
  inventoryService.movements(q),
);
export const createItem = apiThunk('inventory/create', (body: Q) => inventoryService.create(body));
export const updateItem = apiThunk('inventory/update', (a: { id: string; body: Q }) =>
  inventoryService.update(a),
);
export const deleteItem = apiThunk('inventory/delete', (id: string) => inventoryService.remove(id));
export const moveStock = apiThunk('inventory/stock', (a: { id: string; body: Q }) =>
  inventoryService.stock(a),
);
export const reverseMovement = apiThunk('inventory/reverse', (a: { id: string; body: Q }) =>
  inventoryService.reverse(a),
);
