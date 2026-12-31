import { apiThunk } from '../../store/helpers';
import { hostelDashboardService } from '../../service/hostelDashboard.service';

export const fetchHostelDashboard = apiThunk('hostelDashboard/fetch', (id: string) =>
  hostelDashboardService.get(id),
);
