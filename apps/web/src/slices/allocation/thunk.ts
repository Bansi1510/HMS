import { apiThunk } from '../../store/helpers';
import { allocationService as svc } from '../../service/allocation.service';

export const fetchAllocations = apiThunk('allocation/fetchAll', (p: Record<string, unknown>) =>
  svc.list(p),
);
export const fetchFreeBeds = apiThunk('allocation/fetchFreeBeds', async (hostelId: string) => ({
  hostelId,
  rows: (await svc.freeBeds(hostelId)).rows,
}));
export const allocateBed = apiThunk('allocation/allocate', (body: Record<string, unknown>) =>
  svc.allocate(body),
);
export const updateAllocationRent = apiThunk(
  'allocation/updateRent',
  (a: { id: string; rent: number }) => svc.updateRent(a.id, a.rent),
);
export const transferAllocation = apiThunk(
  'allocation/transfer',
  (a: { id: string; bedId: string; reason: string }) => svc.transfer(a.id, a.bedId, a.reason),
);
export const allocationAction = apiThunk(
  'allocation/action',
  (a: { id: string; kind: string; body: Record<string, unknown> }) => svc.act(a.id, a.kind, a.body),
);
export const checkInAllocation = apiThunk('allocation/checkIn', (id: string) => svc.checkIn(id));
