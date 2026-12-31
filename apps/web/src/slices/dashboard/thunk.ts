import { apiThunk } from '../../store/helpers';
import { dashboardService } from '../../service/dashboard.service';

export const fetchDashboard = apiThunk('dashboard/fetch', () => dashboardService.organization());
