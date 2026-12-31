import { apiThunk } from '../../store/helpers';
import { noteActionService } from '../../service/noteAction.service';

export const postNote = apiThunk(
  'noteAction/post',
  (a: { path: string; body: Record<string, unknown> }) => noteActionService.post(a.path, a.body),
);
