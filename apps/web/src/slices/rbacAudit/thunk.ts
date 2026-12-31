import { apiThunk } from '../../store/helpers';
import { rbacAuditService } from '../../service/rbacAudit.service';

export const fetchRbacAudit = apiThunk('rbacAudit/fetchAll', () => rbacAuditService.list());
