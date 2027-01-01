import { apiThunk } from '../../store/helpers';
import { staffAttendanceService } from '../../service/staffAttendance.service';

export const fetchStaffRoster = apiThunk(
  'staffAttendance/roster',
  (p: { hostelId: string; date: string }) => staffAttendanceService.roster(p),
);
export const fetchStaffSummary = apiThunk(
  'staffAttendance/summary',
  (p: { hostelId: string; month: string }) => staffAttendanceService.summary(p),
);
export const markStaffAttendance = apiThunk(
  'staffAttendance/mark',
  (body: Record<string, unknown>) => staffAttendanceService.mark(body),
);
