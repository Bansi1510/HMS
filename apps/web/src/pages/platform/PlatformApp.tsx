import { createContext, lazy, Suspense, useCallback, useContext, useEffect } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { RESET_STORE } from '../../store';
import { fetchPlatformMe, platformLogout } from '../../slices/platformAuth/thunk';
import { clearPlatformAdmin, selectPlatformMe } from '../../slices/platformAuth/reducer';
import { platformAuthService } from '../../service/platformAuth.service';
import { Skeleton, Spinner } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { useTheme } from '../../lib/theme';

interface Admin {
  id: string;
  name: string;
  role: 'super_admin' | 'support';
}
const Ctx = createContext<{ admin: Admin; logout: () => Promise<void> }>(null as any);
export const usePlatform = () => useContext(Ctx);
const Home = lazy(() => import('./PlatformHome'));
const Dashboard = lazy(() => import('./PlatformDashboard'));
const Organizations = lazy(() => import('./PlatformOrganizations'));
const Hostels = lazy(() => import('./PlatformHostels'));
const Billing = lazy(() => import('./PlatformBilling'));
const Audit = lazy(() => import('./PlatformAudit'));

function Shell() {
  const { admin, logout } = usePlatform();
  const { theme, set } = useTheme();
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 rounded px-3 py-2 font-medium ${isActive ? 'bg-primary/10 text-primary' : 'text-ink hover:bg-page'}`;
  return (
    <div className="min-h-screen">
      <header className="flex h-header items-center gap-4 border-b border-line bg-card px-4 shadow-card">
        <div className="flex items-center gap-2 font-semibold text-heading">
          <span className="grid h-8 w-8 place-items-center rounded bg-danger text-white">
            <Icon name="shield" size={16} />
          </span>
          Platform Console
        </div>
        <nav className="flex gap-1" aria-label="Platform navigation">
          <NavLink end to="/platform" className={link}>
            <Icon name="building" size={16} />
            Hostels
          </NavLink>
          <NavLink to="/platform/dashboard" className={link}>
            <Icon name="dashboard" size={16} />
            Dashboard
          </NavLink>
          <NavLink to="/platform/organizations" className={link}>
            <Icon name="building" size={16} />
            Organizations
          </NavLink>
          <NavLink to="/platform/billing" className={link}>
            <Icon name="wallet" size={16} />
            Billing
          </NavLink>
          {admin.role === 'super_admin' && (
            <NavLink to="/platform/audit" className={link}>
              <Icon name="list" size={16} />
              Audit log
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-muted sm:block">
            {admin.name} · {admin.role.replace('_', ' ')}
          </span>
          <button
            className="rounded p-2 hover:bg-page"
            aria-label="Toggle dark mode"
            onClick={() => set('layoutMode', theme.layoutMode === 'dark' ? 'light' : 'dark')}
          >
            <Icon name={theme.layoutMode === 'dark' ? 'sun' : 'moon'} />
          </button>
          <button className="btn-light btn-sm" onClick={() => void logout()}>
            <Icon name="logout" size={14} />
            Logout
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 lg:p-6">
        <Suspense fallback={<Skeleton rows={6} />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
export default function PlatformApp() {
  const dispatch = useAppDispatch();
  const me = useAppSelector(selectPlatformMe);
  const admin: Admin | null = me.data;
  const loading = me.status === 'idle' || me.status === 'loading';
  const load = useCallback(() => {
    if (!platformAuthService.hasSession()) dispatch(clearPlatformAdmin());
    else void dispatch(fetchPlatformMe());
  }, [dispatch]);
  useEffect(() => {
    platformAuthService.onSessionExpired(() => dispatch(clearPlatformAdmin()));
    load();
  }, [dispatch, load]);
  const logout = async () => {
    await dispatch(platformLogout());
    dispatch({ type: RESET_STORE });
    dispatch(clearPlatformAdmin());
  };
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner />
      </div>
    );
  if (!admin) return <Navigate to="/login" replace />;
  return (
    <Ctx.Provider value={{ admin, logout }}>
      <Routes>
        <Route path="/platform" element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="organizations" element={<Organizations />} />
          <Route path="hostels" element={<Hostels />} />
          <Route path="billing" element={<Billing />} />
          <Route
            path="audit"
            element={admin.role === 'super_admin' ? <Audit /> : <Navigate to="/platform" replace />}
          />
          <Route path="*" element={<Navigate to="/platform" replace />} />
        </Route>
      </Routes>
    </Ctx.Provider>
  );
}
