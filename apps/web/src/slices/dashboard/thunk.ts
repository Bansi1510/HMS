import { apiThunk } from '../../store/helpers';
import { dashboardService, type DashboardRange } from '../../service/dashboard.service';

export const fetchDashboard = apiThunk('dashboard/fetch', (range?: DashboardRange) =>
  dashboardService.organization(range),
);
