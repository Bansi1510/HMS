import { apiThunk } from '../../store/helpers';
import { messAttendanceService } from '../../service/messAttendance.service';

export const fetchMessRoster = apiThunk(
  'messAttendance/roster',
  (p: { hostelId: string; date: string; meal: string }) => messAttendanceService.roster(p),
);
export const markMessAttendance = apiThunk('messAttendance/mark', (body: Record<string, unknown>) =>
  messAttendanceService.mark(body),
);
export const fetchMessSummary = apiThunk(
  'messAttendance/summary',
  (p: { hostelId: string; from: string; to: string }) => messAttendanceService.summary(p),
);
