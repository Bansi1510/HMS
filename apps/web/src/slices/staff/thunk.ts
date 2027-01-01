import { apiThunk } from '../../store/helpers';
import { staffService } from '../../service/staff.service';

type Q = Record<string, unknown>;
export const fetchStaff = apiThunk('staff/fetchAll', (q: Q) => staffService.list(q));
export const createStaff = apiThunk('staff/create', (body: Q) => staffService.create(body));
export const updateStaff = apiThunk('staff/update', (a: { id: string; body: Q }) =>
  staffService.update(a),
);
export const deleteStaff = apiThunk('staff/delete', (id: string) => staffService.remove(id));
