import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { papi, platformSession, setPlatformLogoutHandler } from '../../lib/platformApi';
import { Field, Skeleton, Spinner, errMsg } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { useTheme } from '../../lib/theme';

interface Admin {
  id: string;
  name: string;
  role: 'super_admin' | 'support';
}
const Ctx = createContext<{ admin: Admin; logout: () => Promise<void> }>(null as any);
export const usePlatform = () => useContext(Ctx);
const Dashboard = lazy(() => import('./PlatformDashboard'));
const Organizations = lazy(() => import('./PlatformOrganizations'));
const Hostels = lazy(() => import('./PlatformHostels'));
const Billing = lazy(() => import('./PlatformBilling'));
const Audit = lazy(() => import('./PlatformAudit'));

function PlatformLogin({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<'m' | 'o'>('m');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hint, setHint] = useState('');
  const [usePw, setUsePw] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const signIn = async () => {
    setBusy(true);
    setErr('');
    try {
      const d = await papi<any>('/auth/password', { body: { username, password }, auth: false });
      platformSession.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      onDone();
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = await papi<any>('/auth/otp/request', { body: { mobile }, auth: false });
      setStep('o');
      setHint(r.devOtp ? `Development mode — OTP ${r.devOtp}` : '');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setBusy(true);
    setErr('');
    try {
      const d = await papi<any>('/auth/otp/verify', { body: { mobile, otp }, auth: false });
      platformSession.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      onDone();
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-page p-4">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded bg-danger text-white">
            <Icon name="shield" size={26} />
          </div>
          <h4 className="text-lg">Platform Console</h4>
          <p className="text-muted">Super Admin sign in</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void (usePw ? signIn() : step === 'm' ? send() : verify());
          }}
        >
          {usePw ? (
            <>
              <Field label="Username" required>
                <input
                  className="input"
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field label="Password" required>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            </>
          ) : step === 'm' ? (
            <Field label="Admin mobile number" required>
              <input
                className="input"
                autoFocus
                inputMode="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
              />
            </Field>
          ) : (
            <>
              <p className="mb-3 text-muted">
                Enter the 6-digit code sent to <b className="text-ink">{mobile}</b>
              </p>
              {hint && <p className="mb-3 rounded bg-warning/15 p-2 text-xs">{hint}</p>}
              <Field label="One-time password" required>
                <input
                  className="input tracking-[0.5em]"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
            </>
          )}
          {err && (
            <p className="mb-3 text-xs text-danger" role="alert">
              {err}
            </p>
          )}
          <button
            className="btn-primary w-full"
            disabled={
              busy ||
              (usePw
                ? username.trim().length < 3 || !password
                : step === 'm'
                  ? mobile.trim().length < 10
                  : otp.length !== 6)
            }
          >
            {busy ? (
              <Spinner />
            ) : usePw ? (
              'Sign in'
            ) : step === 'm' ? (
              'Send OTP'
            ) : (
              'Verify & sign in'
            )}
          </button>
          <button
            type="button"
            className="btn-light mt-2 w-full"
            onClick={() => {
              setUsePw(!usePw);
              setErr('');
              setStep('m');
            }}
          >
            {usePw ? 'Use mobile OTP instead' : 'Use username & password'}
          </button>
        </form>
      </div>
    </div>
  );
}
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
            <Icon name="dashboard" size={16} />
            Dashboard
          </NavLink>
          <NavLink to="/platform/organizations" className={link}>
            <Icon name="building" size={16} />
            Organizations
          </NavLink>
          <NavLink to="/platform/hostels" className={link}>
            <Icon name="building" size={16} />
            Hostels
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
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!platformSession.get()) {
      setAdmin(null);
      return setLoading(false);
    }
    try {
      setAdmin(await papi<Admin>('/me'));
    } catch {
      setAdmin(null);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    setPlatformLogoutHandler(() => setAdmin(null));
    void load();
  }, [load]);
  const logout = async () => {
    try {
      await papi('/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* already gone */
    }
    platformSession.set(null);
    setAdmin(null);
  };
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner />
      </div>
    );
  if (!admin)
    return (
      <PlatformLogin
        onDone={() => {
          setLoading(true);
          void load();
        }}
      />
    );
  return (
    <Ctx.Provider value={{ admin, logout }}>
      <Routes>
        <Route path="/platform" element={<Shell />}>
          <Route index element={<Dashboard />} />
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
