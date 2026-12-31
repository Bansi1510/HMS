import { apiThunk } from '../../store/helpers';
import { fineService, type FineQuery } from '../../service/fine.service';

export const fetchFines = apiThunk('fine/fetchAll', (q: FineQuery) => fineService.list(q));
export const createFine = apiThunk('fine/create', (body: Record<string, unknown>) =>
  fineService.create(body),
);
