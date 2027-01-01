import { apiThunk } from '../../store/helpers';
import { dependentsService } from '../../service/dependents.service';

export const checkDependents = apiThunk(
  'dependents/check',
  (a: { entity: string; id: string; platform?: boolean }) => dependentsService.check(a),
);
