// Plain API calls for organization members & their roles (no Redux in here).
import { api, qs } from '../lib/api';

export interface MemberQuery {
  page?: number;
  limit?: number;
  q?: string;
}
export const userService = {
  list: (p: MemberQuery) =>
    api<{ rows: any[]; meta: any }>(`/organizations/members${qs({ ...p })}`),
  create: (body: Record<string, unknown>) => api('/organizations/members', { body }),
  setStatus: (id: string, status: string) =>
    api(`/organizations/members/${id}/status`, { method: 'PATCH', body: { status } }),
  roles: (memberId: string) => api<any[]>(`/rbac/members/${memberId}/roles`),
  assignRole: (memberId: string, roleId: string) =>
    api(`/rbac/members/${memberId}/roles`, { body: { roleId } }),
  revokeRole: (userRoleId: string) => api(`/rbac/user-roles/${userRoleId}`, { method: 'DELETE' }),
};
