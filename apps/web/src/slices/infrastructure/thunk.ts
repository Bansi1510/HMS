import { apiThunk } from '../../store/helpers';
import { infrastructureService } from '../../service/infrastructure.service';

export const fetchHostel = apiThunk('infrastructure/fetchHostel', (id: string) =>
  infrastructureService.hostel(id),
);
export const saveHostelFacilities = apiThunk(
  'infrastructure/saveFacilities',
  (a: { id: string; facilityIds: string[] }) =>
    infrastructureService.setFacilities(a.id, a.facilityIds),
);
export const bulkCreateRooms = apiThunk(
  'infrastructure/bulkRooms',
  (body: Record<string, unknown>) => infrastructureService.bulkRooms(body),
);
