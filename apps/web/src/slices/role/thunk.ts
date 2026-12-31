import { apiThunk } from '../../store/helpers';
import { roleService } from '../../service/role.service';

export const fetchRoles = apiThunk('role/fetchAll', (includeInactive: boolean) =>
  roleService.list(includeInactive),
);
export const fetchRole = apiThunk('role/fetchOne', (id: string) => roleService.get(id));
export const saveRole = apiThunk(
  'role/save',
  (a: { id?: string; name: string; description: string }) =>
    a.id
      ? roleService.update(a.id, { name: a.name, description: a.description })
      : roleService.create({ name: a.name, description: a.description || undefined }),
);
export const cloneRole = apiThunk('role/clone', (a: { id: string; name: string }) =>
  roleService.clone(a.id, a.name),
);
export const setRoleActive = apiThunk('role/setActive', (a: { id: string; active: boolean }) =>
  roleService.setActive(a.id, a.active),
);
export const deleteRole = apiThunk('role/delete', (id: string) => roleService.remove(id));
export const saveRolePermissions = apiThunk(
  'role/savePermissions',
  (a: { id: string; rightIds: string[] }) => roleService.savePermissions(a.id, a.rightIds),
);
