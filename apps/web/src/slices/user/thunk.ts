import { apiThunk } from '../../store/helpers';
import { userService, type MemberQuery } from '../../service/user.service';

export const fetchMembers = apiThunk('user/fetchAll', (q: MemberQuery) => userService.list(q));
export const fetchMemberRoles = apiThunk('user/fetchRoles', (memberId: string) =>
  userService.roles(memberId),
);
export const createMember = apiThunk('user/create', (body: Record<string, unknown>) =>
  userService.create(body),
);
export const assignMemberRole = apiThunk(
  'user/assignRole',
  (a: { memberId: string; roleId: string }) => userService.assignRole(a.memberId, a.roleId),
);
export const revokeMemberRole = apiThunk('user/revokeRole', (userRoleId: string) =>
  userService.revokeRole(userRoleId),
);
export const setMemberStatus = apiThunk('user/setStatus', (a: { id: string; status: string }) =>
  userService.setStatus(a.id, a.status),
);
