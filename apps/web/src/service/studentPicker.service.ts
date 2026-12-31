// Type-ahead student search used by StudentPicker.
import { api, qs } from '../lib/api';

export const studentPickerService = {
  search: (q: string, status: string) =>
    api<{ rows: any[] }>(`/students${qs({ q, status, limit: 8 })}`),
};
