import { apiThunk } from '../../store/helpers';
import { iconifyService } from '../../service/iconify.service';

export const searchIcons = apiThunk('iconify/search', (a: { query: string; prefix: string }) =>
  iconifyService.search(a.query, a.prefix),
);
