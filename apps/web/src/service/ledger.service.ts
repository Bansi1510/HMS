import { api, qs } from '../lib/api';

export interface LedgerQuery {
  from: string;
  to: string;
  hostelId: string;
}
export const ledgerService = {
  get: (p: LedgerQuery) => api<any>(`/finance/ledger${qs({ ...p })}`),
};
