import { api } from '../lib/api';

export const expenseService = {
  approve: (id: string) => api(`/expenses/${id}/approve`, { body: {} }),
};
