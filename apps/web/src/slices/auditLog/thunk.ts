import { apiThunk } from '../../store/helpers';
import { auditLogService } from '../../service/auditLog.service';

export const fetchAuditLogs = apiThunk('auditLog/fetchAll', (q: Record<string, unknown>) =>
  auditLogService.list(q),
);
export const fetchAuditFacets = apiThunk('auditLog/facets', () => auditLogService.facets());
