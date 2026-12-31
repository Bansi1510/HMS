import { apiThunk } from '../../store/helpers';
import { paymentService, type PaymentQuery } from '../../service/payment.service';

export const fetchPayments = apiThunk('payment/fetchAll', (q: PaymentQuery) =>
  paymentService.list(q),
);
export const collectPayment = apiThunk('payment/collect', (body: Record<string, unknown>) =>
  paymentService.collect(body),
);
export const refundPayment = apiThunk(
  'payment/refund',
  (a: { id: string; body: Record<string, unknown> }) => paymentService.refund(a.id, a.body),
);
