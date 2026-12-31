import { apiThunk } from '../../store/helpers';
import { optionsService } from '../../service/options.service';

export const fetchOptions = apiThunk('options/fetch', async (path: string) => ({
  path,
  rows: (await optionsService.list(path)).rows,
}));
