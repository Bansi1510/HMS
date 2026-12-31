// Plain API calls for sign-in, session and organization switching (no Redux in here).
import { api, sessionStore, setLogoutHandler } from '../lib/api';
import { papi, platformSession } from '../lib/platformApi';
import type { MenuGroup } from '../lib/permissions';

export interface OrgRef {
  organizationId: string;
  name: string;
  slug: string;
  memberType: string;
}
export interface Me {
  isOwner: boolean;
  permissions: string[];
  menu: MenuGroup[];
  hostelScoped: Record<string, string[]>;
}
export interface LoginData {
  accessToken: string;
  refreshToken: string;
  activeOrganizationId: string | null;
  organizations?: OrgRef[];
  [k: string]: any;
}
export type AuthStatus = 'loading' | 'anonymous' | 'no-org' | 'ready';
export interface AuthSnapshot {
  status: AuthStatus;
  organizations: OrgRef[];
  activeOrganizationId: string | null;
  me: Me | null;
}
const decode = (t: string) => {
  try {
    return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return {};
  }
};
const DEVICE = () => ({
  id: navigator.userAgent.slice(0, 90),
  name: 'Web browser',
  platform: 'web',
});

export const authService = {
  onUnauthorized: (fn: () => void) => setLogoutHandler(fn),
  clearSession: () => sessionStore.set(null),
  setSession: (d: { accessToken: string; refreshToken: string }) =>
    sessionStore.set({ accessToken: d.accessToken, refreshToken: d.refreshToken }),
  /** Reads the stored session and loads who/what the user is. Never throws: a bad session becomes `anonymous`. */
  async bootstrap(): Promise<AuthSnapshot> {
    const anonymous: AuthSnapshot = {
      status: 'anonymous',
      organizations: [],
      activeOrganizationId: null,
      me: null,
    };
    if (!sessionStore.get()) return anonymous;
    try {
      const who = await api<{ activeOrganizationId: string | null; organizations: OrgRef[] }>(
        '/auth/me',
      );
      const oid = decode(sessionStore.get()!.accessToken).oid ?? who.activeOrganizationId;
      if (!oid)
        return {
          status: 'no-org',
          organizations: who.organizations,
          activeOrganizationId: oid,
          me: null,
        };
      const me = await api<Me>('/rbac/me');
      return {
        status: 'ready',
        organizations: who.organizations,
        activeOrganizationId: oid,
        me,
      };
    } catch {
      sessionStore.set(null);
      return anonymous;
    }
  },
  me: () => api<Me>('/rbac/me'),
  async switchOrganization(organizationId: string) {
    const r = await api<{ accessToken: string; refreshToken: string }>(
      '/auth/switch-organization',
      { body: { organizationId } },
    );
    authService.setSession(r);
  },
  async logout() {
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* already gone */
    }
  },
  requestOtp: (mobile: string) =>
    api<{ devOtp?: string }>('/auth/otp/request', { body: { mobile }, auth: false }),
  verifyOtp: (mobile: string, otp: string) =>
    api<any>('/auth/otp/verify', { body: { mobile, otp, device: DEVICE() }, auth: false }),
  /** System Admin credentials continue into the platform console; anything else is a normal hostel login. */
  async passwordLogin(username: string, password: string) {
    try {
      const p = await papi<any>('/auth/password', { body: { username, password }, auth: false });
      platformSession.set({ accessToken: p.accessToken, refreshToken: p.refreshToken });
      return { platform: true as const, data: null };
    } catch {
      /* not a system admin */
    }
    const data = await api<any>('/auth/password/login', {
      body: { username, password, device: DEVICE() },
      auth: false,
    });
    return { platform: false as const, data };
  },
  /** The OTP session may only call /auth/* until the password is replaced. */
  async changeTemporaryPassword(pending: LoginData, newPassword: string) {
    authService.setSession(pending);
    await api('/auth/password/change', {
      body: { currentPassword: pending.credentials.temporaryPassword, newPassword },
    });
  },
  createOrganization: (body: Record<string, string>) => api<any>('/organizations', { body }),
};
