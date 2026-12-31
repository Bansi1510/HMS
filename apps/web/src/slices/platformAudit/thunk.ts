import { apiThunk } from '../../store/helpers';
import { platformAuditService } from '../../service/platformAudit.service';

export const fetchPlatformAudit = apiThunk('platformAudit/fetch', () =>
  platformAuditService.list(),
);
