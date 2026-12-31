import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { hasPermission } from './permissions';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { RESET_STORE } from '../store';
import { authService, type LoginData, type Me, type OrgRef } from '../service/auth.service';
import { selectAuth, markAnonymous } from '../slices/auth/reducer';
import { bootstrapAuth, fetchMe, logoutApi, switchOrganizationApi } from '../slices/auth/thunk';

export type { Me, OrgRef };
interface AuthCtx {
  status: 'loading' | 'anonymous' | 'no-org' | 'ready';
  organizations: OrgRef[];
  activeOrganizationId: string | null;
  me: Me | null;
  can: (key: string | string[], all?: boolean) => boolean;
  completeLogin: (d: LoginData) => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  reloadMe: () => Promise<void>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const { status, organizations, activeOrganizationId, me } = useAppSelector(selectAuth);

  /** Forget the session and wipe every slice so no tenant data survives sign-out. */
  const clear = useCallback(() => {
    authService.clearSession();
    dispatch({ type: RESET_STORE });
    dispatch(markAnonymous());
  }, [dispatch]);
  useEffect(() => authService.onUnauthorized(clear), [clear]);

  const bootstrap = useCallback(async () => {
    const r = await dispatch(bootstrapAuth())
      .unwrap()
      .catch(() => null);
    if (!r || r.status === 'anonymous') clear();
  }, [dispatch, clear]);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const completeLogin: AuthCtx['completeLogin'] = async (d) => {
    authService.setSession(d);
    dispatch({ type: RESET_STORE }); // never show another session's cached data
    await bootstrap();
  };
  const switchOrganization = async (organizationId: string) => {
    await dispatch(switchOrganizationApi(organizationId)).unwrap();
    dispatch({ type: RESET_STORE }); // never show another organization's cached data
    await bootstrap();
  };
  const logout = async () => {
    await dispatch(logoutApi());
    clear();
  };
  const reloadMe = async () => {
    await dispatch(fetchMe()).unwrap();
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
