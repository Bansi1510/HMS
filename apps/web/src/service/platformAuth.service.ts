// Super Admin session calls (separate realm from the tenant session).
import { papi, platformSession, setPlatformLogoutHandler } from '../lib/platformApi';

export const platformAuthService = {
  hasSession: () => !!platformSession.get(),
  me: () => papi<any>('/me'),
  /** Server logout is best effort; the local session is always cleared. */
  async logout() {
    try {
      await papi('/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* already gone */
    }
    platformSession.set(null);
  },
  onSessionExpired: (fn: () => void) => setPlatformLogoutHandler(fn),
};
