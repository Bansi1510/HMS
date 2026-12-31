import { apiThunk } from '../../store/helpers';
import { platformDashboardService } from '../../service/platformDashboard.service';

export const fetchPlatformDashboard = apiThunk('platformDashboard/fetch', () =>
  platformDashboardService.get(),
);
