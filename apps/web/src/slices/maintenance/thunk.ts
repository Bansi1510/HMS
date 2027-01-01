import { apiThunk } from '../../store/helpers';
import { maintenanceService } from '../../service/maintenance.service';

type Q = Record<string, unknown>;
export const fetchMaintenance = apiThunk('maintenance/fetchAll', (q: Q) =>
  maintenanceService.list(q),
);
export const fetchMaintenanceSummary = apiThunk('maintenance/summary', (q: Q) =>
  maintenanceService.summary(q),
);
export const fetchMaintenanceRefs = apiThunk('maintenance/refs', async (hostelId: string) => {
  const [staff, rooms, complaints] = await Promise.all([
    maintenanceService.staff(hostelId),
    maintenanceService.rooms(hostelId),
    maintenanceService.complaints(hostelId),
  ]);
  return { hostelId, staff: staff.rows, rooms: rooms.rows, complaints: complaints.rows };
});
export const createMaintenance = apiThunk('maintenance/create', (body: Q) =>
  maintenanceService.create(body),
);
export const updateMaintenance = apiThunk('maintenance/update', (a: { id: string; body: Q }) =>
  maintenanceService.update(a),
);
export const approveMaintenance = apiThunk('maintenance/approve', (a: { id: string; body: Q }) =>
  maintenanceService.approve(a),
);
export const startMaintenance = apiThunk('maintenance/start', (id: string) =>
  maintenanceService.start(id),
);
export const completeMaintenance = apiThunk('maintenance/complete', (a: { id: string; body: Q }) =>
  maintenanceService.complete(a),
);
export const deleteMaintenance = apiThunk('maintenance/delete', (id: string) =>
  maintenanceService.remove(id),
);
