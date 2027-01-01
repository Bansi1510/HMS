import { apiThunk } from '../../store/helpers';
import { assetService } from '../../service/asset.service';

type Q = Record<string, unknown>;
export const fetchAssets = apiThunk('asset/fetchAll', (q: Q) => assetService.list(q));
export const fetchAssetsSummary = apiThunk('asset/summary', (q: Q) => assetService.summary(q));
export const fetchAssetRefs = apiThunk('asset/refs', async (hostelId: string) => {
  const [rooms, staff, vendors] = await Promise.all([
    assetService.rooms(hostelId),
    assetService.staff(hostelId),
    assetService.vendors(),
  ]);
  return { hostelId, rooms: rooms.rows, staff: staff.rows, vendors: vendors.rows };
});
export const fetchAssetHistory = apiThunk('asset/history', (id: string) =>
  assetService.history(id),
);
export const createAsset = apiThunk('asset/create', (body: Q) => assetService.create(body));
export const updateAsset = apiThunk('asset/update', (a: { id: string; body: Q }) =>
  assetService.update(a),
);
export const setAssetStatus = apiThunk('asset/status', (a: { id: string; body: Q }) =>
  assetService.status(a),
);
export const deleteAsset = apiThunk('asset/delete', (id: string) => assetService.remove(id));
