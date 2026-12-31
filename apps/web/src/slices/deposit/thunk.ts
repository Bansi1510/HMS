import { apiThunk } from '../../store/helpers';
import { depositService as svc } from '../../service/deposit.service';

export const fetchDeposits = apiThunk('deposit/fetchAll', (p: Record<string, unknown>) =>
  svc.list(p),
);
export const fetchDeposit = apiThunk('deposit/fetchOne', (id: string) => svc.get(id));
export const collectDeposit = apiThunk('deposit/collect', (body: Record<string, unknown>) =>
  svc.collect(body),
);
export const refundDeposit = apiThunk(
  'deposit/refund',
  (a: { id: string; body: Record<string, unknown> }) => svc.refund(a.id, a.body),
);
export const forfeitDeposit = apiThunk(
  'deposit/forfeit',
  (a: { id: string; body: Record<string, unknown> }) => svc.forfeit(a.id, a.body),
);
