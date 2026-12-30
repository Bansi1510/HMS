import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, sessionStore, setLogoutHandler } from './api';
import { hasPermission, type MenuGroup } from './permissions';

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
interface AuthCtx {
  status: 'loading' | 'anonymous' | 'no-org' | 'ready';
  organizations: OrgRef[];
  activeOrganizationId: string | null;
  me: Me | null;
  can: (key: string | string[], all?: boolean) => boolean;
  completeLogin: (d: {
    accessToken: string;
    refreshToken: string;
    activeOrganizationId: string | null;
    organizations?: OrgRef[];
  }) => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  reloadMe: () => Promise<void>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);
const decode = (t: string) => {
  try {
    return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return {};
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AuthCtx['status']>('loading');
  const [organizations, setOrganizations] = useState<OrgRef[]>([]);
  const [activeOrganizationId, setActive] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  const clear = useCallback(() => {
    sessionStore.set(null);
    qc.clear();
    setMe(null);
    setOrganizations([]);
    setActive(null);
    setStatus('anonymous');
  }, [qc]);
  useEffect(() => setLogoutHandler(clear), [clear]);

  const bootstrap = useCallback(async () => {
    const s = sessionStore.get();
    if (!s) return setStatus('anonymous');
    try {
      const who = await api<{ activeOrganizationId: string | null; organizations: OrgRef[] }>(
        '/auth/me',
      );
      setOrganizations(who.organizations);
      const oid = decode(sessionStore.get()!.accessToken).oid ?? who.activeOrganizationId;
      setActive(oid);
      if (!oid) return setStatus('no-org');
      setMe(await api<Me>('/rbac/me'));
      setStatus('ready');
    } catch {
      clear();
    }
  }, [clear]);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const completeLogin: AuthCtx['completeLogin'] = async (d) => {
    sessionStore.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
    qc.clear();
    await bootstrap();
  };
  const switchOrganization = async (organizationId: string) => {
    const r = await api<{ accessToken: string; refreshToken: string }>(
      '/auth/switch-organization',
      { body: { organizationId } },
    );
    sessionStore.set({ accessToken: r.accessToken, refreshToken: r.refreshToken });
    qc.clear(); // never show another organization's cached data
    await bootstrap();
  };
  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* already gone */
    }
    clear();
  };
  const reloadMe = async () => {
    setMe(await api<Me>('/rbac/me'));
  };

  const value = useMemo<AuthCtx>(
    () => ({
      status,
      organizations,
      activeOrganizationId,
      me,
      can: (key, all) => !!me && hasPermission(me.permissions, key, all),
      completeLogin,
      switchOrganization,
      reloadMe,
      logout,
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }),
    [status, organizations, activeOrganizationId, me],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
