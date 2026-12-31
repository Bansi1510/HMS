import { apiThunk } from '../../store/helpers';
import { invoiceService, type InvoiceQuery } from '../../service/invoice.service';

export const fetchInvoices = apiThunk('invoice/fetchAll', (q: InvoiceQuery) =>
  invoiceService.list(q),
);
export const fetchInvoice = apiThunk('invoice/fetchOne', (id: string) => invoiceService.get(id));
export const createInvoice = apiThunk('invoice/create', (body: Record<string, unknown>) =>
  invoiceService.create(body),
);
export const generateInvoices = apiThunk('invoice/generate', (body: Record<string, unknown>) =>
  invoiceService.generate(body),
);
