// Plain API calls for the permission catalogue: groups, modules, rights (no Redux in here).
import { api } from '../lib/api';

export type CatalogueKind = 'group' | 'module' | 'right';
const PATH: Record<CatalogueKind, string> = { group: 'groups', module: 'modules', right: 'rights' };
export const catalogueService = {
  tree: () => api<any[]>('/rbac/catalogue'),
  all: () => api<any[]>('/rbac/catalogue?includeInactive=true'),
  create: (kind: CatalogueKind, body: Record<string, unknown>) =>
    api(`/rbac/${PATH[kind]}`, { body }),
  update: (kind: CatalogueKind, id: string, body: Record<string, unknown>) =>
    api(`/rbac/${PATH[kind]}/${id}`, { method: 'PATCH', body }),
  remove: (kind: CatalogueKind, id: string) =>
    api(`/rbac/${PATH[kind]}/${id}`, { method: 'DELETE' }),
  reorder: (kind: CatalogueKind, ids: string[]) =>
    api(`/rbac/${PATH[kind]}-order`, { method: 'PUT', body: { ids } }),
};
