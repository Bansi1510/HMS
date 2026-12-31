import { apiThunk } from '../../store/helpers';
import { authService, type AuthSnapshot, type LoginData } from '../../service/auth.service';

export const bootstrapAuth = apiThunk<void, AuthSnapshot>('auth/bootstrap', () =>
  authService.bootstrap(),
);
export const fetchMe = apiThunk('auth/fetchMe', () => authService.me());
export const switchOrganizationApi = apiThunk('auth/switchOrganization', (id: string) =>
  authService.switchOrganization(id),
);
export const logoutApi = apiThunk('auth/logout', () => authService.logout());
export const requestOtp = apiThunk('auth/requestOtp', (mobile: string) =>
  authService.requestOtp(mobile),
);
export const verifyOtp = apiThunk('auth/verifyOtp', (a: { mobile: string; otp: string }) =>
  authService.verifyOtp(a.mobile, a.otp),
);
export const passwordLogin = apiThunk(
  'auth/passwordLogin',
  (a: { username: string; password: string }) => authService.passwordLogin(a.username, a.password),
);
export const changeTemporaryPassword = apiThunk(
  'auth/changeTemporaryPassword',
  (a: { pending: LoginData; newPassword: string }) =>
    authService.changeTemporaryPassword(a.pending, a.newPassword),
);
export const createOrganization = apiThunk(
  'auth/createOrganization',
  (body: Record<string, string>) => authService.createOrganization(body),
);
