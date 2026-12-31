import { apiThunk } from '../../store/helpers';
import { platformAuthService } from '../../service/platformAuth.service';

export const fetchPlatformMe = apiThunk('platformAuth/me', () => platformAuthService.me());
export const platformLogout = apiThunk('platformAuth/logout', () => platformAuthService.logout());
