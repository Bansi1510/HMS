import { apiThunk } from '../../store/helpers';
import { complaintService } from '../../service/complaint.service';

type Q = Record<string, unknown>;
export const fetchComplaints = apiThunk('complaint/fetchAll', (q: Q) => complaintService.list(q));
export const fetchComplaintSummary = apiThunk('complaint/summary', (q: Q) =>
  complaintService.summary(q),
);
export const fetchComplaint = apiThunk('complaint/fetchOne', (id: string) =>
  complaintService.get(id),
);
export const fetchComplaintRefs = apiThunk('complaint/refs', async (hostelId: string) => {
  const [staff, rooms] = await Promise.all([
    complaintService.staff(hostelId),
    complaintService.rooms(hostelId),
  ]);
  return { hostelId, staff: staff.rows, rooms: rooms.rows };
});
export const createComplaint = apiThunk('complaint/create', (body: Q) =>
  complaintService.create(body),
);
export const updateComplaint = apiThunk('complaint/update', (a: { id: string; body: Q }) =>
  complaintService.update(a),
);
export const assignComplaint = apiThunk(
  'complaint/assign',
  (a: { id: string; staffId: string | null }) => complaintService.assign(a),
);
export const setComplaintStatus = apiThunk(
  'complaint/status',
  (a: { id: string; status: string; note?: string }) => complaintService.setStatus(a),
);
export const commentComplaint = apiThunk(
  'complaint/comment',
  (a: { id: string; body: string; isInternal: boolean }) => complaintService.comment(a),
);
export const deleteComplaint = apiThunk('complaint/delete', (id: string) =>
  complaintService.remove(id),
);
