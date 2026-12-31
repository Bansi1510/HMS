import { apiThunk } from '../../store/helpers';
import { platformEnterService } from '../../service/platformEnter.service';

export const enterPlatformOrganization = apiThunk(
  'platformEnter/enter',
  (a: { orgId: string; userId?: string }) => platformEnterService.enter(a.orgId, a.userId),
);
