import { apiThunk } from '../../store/helpers';
import { ledgerService, type LedgerQuery } from '../../service/ledger.service';

export const fetchLedger = apiThunk('ledger/fetch', (q: LedgerQuery) => ledgerService.get(q));
