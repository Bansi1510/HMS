import { apiThunk } from '../../store/helpers';
import { accountService } from '../../service/account.service';

export const fetchSessions = apiThunk('account/fetchSessions', () => accountService.sessions());
export const fetchLoginHistory = apiThunk('account/fetchLoginHistory', () =>
  accountService.history(),
);
export const killSession = apiThunk('account/killSession', (id: string) => accountService.kill(id));
export const logoutAllDevices = apiThunk('account/logoutAll', () => accountService.logoutAll());
