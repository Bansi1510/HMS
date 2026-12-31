import { apiThunk } from '../../store/helpers';
import { messSubscriptionService } from '../../service/messSubscription.service';

type Q = Record<string, unknown>;
export const fetchMessSubscriptions = apiThunk('messSubscription/fetchAll', (q: Q) =>
  messSubscriptionService.list(q),
);
export const createMessSubscription = apiThunk('messSubscription/create', (body: Q) =>
  messSubscriptionService.create(body),
);
export const setMessSubscriptionStatus = apiThunk(
  'messSubscription/setStatus',
  (a: { id: string; status: string }) => messSubscriptionService.setStatus(a),
);
