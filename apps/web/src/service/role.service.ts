// Plain API calls for roles & their permissions (no Redux in here).
import { api } from '../lib/api';

export const roleService = {
  list: (includeInactive: boolean) => api<any[]>(`/rbac/roles?includeInactive=${includeInactive}`),
  get: (id: string) => api<any>(`/rbac/roles/${id}`),
  create: (body: Record<string, unknown>) => api('/rbac/roles', { body }),
  update: (id: string, body: Record<string, unknown>) =>
    api(`/rbac/roles/${id}`, { method: 'PATCH', body }),
  clone: (id: string, name: string) => api(`/rbac/roles/${id}/clone`, { body: { name } }),
  setActive: (id: string, active: boolean) =>
    api(`/rbac/roles/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST', body: {} }),
  remove: (id: string) => api(`/rbac/roles/${id}`, { method: 'DELETE' }),
  savePermissions: (id: string, rightIds: string[]) =>
    api(`/rbac/roles/${id}/permissions`, { method: 'PUT', body: { rightIds } }),
};
