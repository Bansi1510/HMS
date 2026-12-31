// Plain API calls for sessions & login history (no Redux in here).
import { api } from '../lib/api';

export const accountService = {
  sessions: () => api<any[]>('/auth/sessions'),
  history: () => api<any[]>('/auth/login-history'),
  kill: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
  logoutAll: () => api('/auth/logout-all', { method: 'POST', body: {} }),
};
