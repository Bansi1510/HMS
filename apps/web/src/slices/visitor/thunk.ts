import { apiThunk } from '../../store/helpers';
import { visitorService } from '../../service/visitor.service';

type Q = Record<string, unknown>;
export const fetchVisitors = apiThunk('visitor/fetchAll', (q: Q) => visitorService.list(q));
export const createVisitor = apiThunk('visitor/create', (body: Q) => visitorService.create(body));
export const deleteVisitor = apiThunk('visitor/delete', (id: string) => visitorService.remove(id));
export const visitorStep = apiThunk('visitor/step', (a: { id: string; action: string }) =>
  visitorService.step(a),
);
