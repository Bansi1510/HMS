import { apiThunk } from '../../store/helpers';
import { platformOrganizationService } from '../../service/platformOrganization.service';

type Q = Record<string, unknown>;
export const fetchPlatformOrganizations = apiThunk('platformOrganization/fetchAll', (q: Q) =>
  platformOrganizationService.list(q),
);
/** Active organizations for the "Add hostel" dropdown. */
export const fetchPlatformOrgOptions = apiThunk('platformOrganization/fetchOptions', (q: Q) =>
  platformOrganizationService.list(q),
);
export const fetchPlatformOrganization = apiThunk('platformOrganization/fetchOne', (id: string) =>
  platformOrganizationService.get(id),
);
export const createPlatformOrganization = apiThunk('platformOrganization/create', (body: Q) =>
  platformOrganizationService.create(body),
);
export const updatePlatformOrganization = apiThunk(
  'platformOrganization/update',
  (a: { id: string; body: Q }) => platformOrganizationService.update(a.id, a.body),
);
export const fetchPlatformMembers = apiThunk('platformOrganization/fetchMembers', (id: string) =>
  platformOrganizationService.members(id),
);
export const changePlatformOrganization = apiThunk(
  'platformOrganization/change',
  (a: { id: string; to: 'suspend' | 'activate'; reason: string }) =>
    platformOrganizationService.change(a.id, a.to, a.reason),
);
