import { api } from '../lib/api';

export interface Dependent {
  label: string;
  count: number;
  permanent?: boolean;
}
export interface DependentsResult {
  entity: string;
  id: string;
  canDelete: boolean;
  dependents: Dependent[];
  message: string | null;
}
export const dependentsService = {
  check: (a: { entity: string; id: string; platform?: boolean }) =>
    api<DependentsResult>(
      a.platform ? `/platform/hostels/${a.id}/dependents` : `/dependents/${a.entity}/${a.id}`,
    ),
};
