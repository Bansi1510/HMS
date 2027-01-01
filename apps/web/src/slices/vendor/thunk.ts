import { apiThunk } from '../../store/helpers';
import { vendorService } from '../../service/vendor.service';

type Q = Record<string, unknown>;
export const fetchVendors = apiThunk('vendor/fetchAll', (q: Q) => vendorService.list(q));
export const createVendor = apiThunk('vendor/create', (body: Q) => vendorService.create(body));
export const updateVendor = apiThunk('vendor/update', (a: { id: string; body: Q }) =>
  vendorService.update(a),
);
export const deleteVendor = apiThunk('vendor/delete', (id: string) => vendorService.remove(id));
