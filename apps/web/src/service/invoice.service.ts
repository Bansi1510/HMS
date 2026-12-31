import { api, qs } from '../lib/api';

export interface InvoiceQuery {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  overdue?: string;
}
export const invoiceService = {
  list: (p: InvoiceQuery) => api<{ rows: any[]; meta: any }>(`/fees/invoices${qs({ ...p })}`),
  get: (id: string) => api<any>(`/fees/invoices/${id}`),
  create: (body: Record<string, unknown>) => api('/fees/invoices', { body }),
  generate: (body: Record<string, unknown>) => api<any>('/fees/invoices/generate', { body }),
};
