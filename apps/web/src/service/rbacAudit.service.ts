// Plain API call for the access audit log (no Redux in here).
import { api } from '../lib/api';

export const rbacAuditService = { list: () => api<any[]>('/rbac/audit') };
