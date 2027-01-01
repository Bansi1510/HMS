import { apiThunk } from '../../store/helpers';
import { shiftService } from '../../service/shift.service';

type Q = Record<string, unknown>;
export const fetchShifts = apiThunk('shift/fetchAll', (q: Q) => shiftService.list(q));
/** Shifts of one hostel, for the staff form's shift picker. */
export const fetchShiftOptions = apiThunk('shift/fetchOptions', (q: Q) => shiftService.list(q));
export const createShift = apiThunk('shift/create', (body: Q) => shiftService.create(body));
export const updateShift = apiThunk('shift/update', (a: { id: string; body: Q }) =>
  shiftService.update(a),
);
export const deleteShift = apiThunk('shift/delete', (id: string) => shiftService.remove(id));
