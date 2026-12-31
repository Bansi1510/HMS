import { apiThunk } from '../../store/helpers';
import { orgProfileService } from '../../service/orgProfile.service';

export const fetchOrgProfile = apiThunk('orgProfile/fetch', () => orgProfileService.get());
export const saveOrgProfile = apiThunk('orgProfile/save', (body: Record<string, unknown>) =>
  orgProfileService.save(body),
);
