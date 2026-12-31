import { api, qs } from '../lib/api';

export interface PaymentQuery {
  page?: number;
  limit?: number;
  q?: string;
  kind?: string;
  from?: string;
  to?: string;
}
export const paymentService = {
  list: (p: PaymentQuery) => api<{ rows: any[]; meta: any }>(`/fees/payments${qs({ ...p })}`),
  collect: (body: Record<string, unknown>) => api<any>('/fees/payments', { body }),
  refund: (id: string, body: Record<string, unknown>) =>
    api<any>(`/fees/payments/${id}/refund`, { body }),
};
