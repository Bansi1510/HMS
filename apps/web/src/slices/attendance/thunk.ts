import { apiThunk } from '../../store/helpers';
import { attendanceService } from '../../service/attendance.service';

export const fetchRoster = apiThunk('attendance/roster', (p: { hostelId: string; date: string }) =>
  attendanceService.roster(p),
);
export const markAttendance = apiThunk('attendance/mark', (body: Record<string, unknown>) =>
  attendanceService.mark(body),
);
export const fetchAttendanceSummary = apiThunk(
  'attendance/summary',
  (p: { hostelId: string; from: string; to: string }) => attendanceService.summary(p),
);
