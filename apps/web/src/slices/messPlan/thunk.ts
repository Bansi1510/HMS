import { apiThunk } from '../../store/helpers';
import { messPlanService } from '../../service/messPlan.service';

type Q = Record<string, unknown>;
export const fetchMessPlans = apiThunk('messPlan/fetchAll', (q: Q) => messPlanService.list(q));
/** Active plans of one hostel, for the "add student to mess" picker. */
export const fetchMessPlanOptions = apiThunk('messPlan/fetchOptions', (q: Q) =>
  messPlanService.list(q),
);
export const createMessPlan = apiThunk('messPlan/create', (body: Q) =>
  messPlanService.create(body),
);
export const updateMessPlan = apiThunk('messPlan/update', (a: { id: string; body: Q }) =>
  messPlanService.update(a),
);
export const deleteMessPlan = apiThunk('messPlan/delete', (id: string) =>
  messPlanService.remove(id),
);
