import { apiThunk } from '../../store/helpers';
import { platformHostelService } from '../../service/platformHostel.service';

type Q = Record<string, unknown>;
/** Super Admin landing cards. */
export const fetchPlatformHome = apiThunk('platformHostel/fetchHome', (q: Q) =>
  platformHostelService.list(q),
);
/** "All hostels" table. */
export const fetchPlatformHostels = apiThunk('platformHostel/fetchAll', (q: Q) =>
  platformHostelService.list(q),
);
/** Dashboard "Registered hostels" card. */
export const fetchPlatformTopHostels = apiThunk('platformHostel/fetchTop', (q: Q) =>
  platformHostelService.list(q),
);
export const createPlatformHostel = apiThunk('platformHostel/create', (body: Q) =>
  platformHostelService.create(body),
);
export const updatePlatformHostel = apiThunk(
  'platformHostel/update',
  (a: { id: string; body: Q }) => platformHostelService.update(a.id, a.body),
);
export const deletePlatformHostel = apiThunk('platformHostel/delete', (id: string) =>
  platformHostelService.remove(id),
);
