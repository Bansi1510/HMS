import { apiThunk } from '../../store/helpers';
import { messMenuService } from '../../service/messMenu.service';

export const fetchMessMenu = apiThunk('messMenu/fetch', (hostelId: string) =>
  messMenuService.get(hostelId),
);
export const saveMessMenu = apiThunk('messMenu/save', (body: Record<string, unknown>) =>
  messMenuService.save(body),
);
