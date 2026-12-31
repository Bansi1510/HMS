import { apiThunk } from '../../store/helpers';
import { leaveService, type LeaveQuery } from '../../service/leave.service';

export const fetchLeaves = apiThunk('leave/fetchAll', (q: LeaveQuery) => leaveService.list(q));
export const createLeave = apiThunk('leave/create', (body: Record<string, unknown>) =>
  leaveService.create(body),
);
export const approveLeave = apiThunk('leave/approve', (id: string) => leaveService.approve(id));
