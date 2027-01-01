import { apiThunk } from '../../store/helpers';
import { hostelDashboardService } from '../../service/hostelDashboard.service';
import type { DashboardRange } from '../../service/dashboard.service';

export const fetchHostelDashboard = apiThunk(
  'hostelDashboard/fetch',
  (a: { id: string; range?: DashboardRange }) => hostelDashboardService.get(a.id, a.range),
);
