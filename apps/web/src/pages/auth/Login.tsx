import { useState } from 'react';
import { api, sessionStore } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { papi, platformSession } from '../../lib/platformApi';
import { Field, Spinner, errMsg } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

type Stage = 'mobile' | 'otp' | 'setup' | 'password';
const DEVICE = () => ({
  id: navigator.userAgent.slice(0, 90),
  name: 'Web browser',
  platform: 'web',
});
const strong = (p: string) => p.length >= 12 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

/**
 * Sign-in:
 *  1. First time: mobile number + OTP. The system then generates a username and a one-time system password,
 *     shown once; the user must replace that password with their own before entering the app.
 *  2. Every later time: username + the password they chose (OTP stays available as a fallback).
 */
export default function Login() {
  const { completeLogin } = useAuth();
  const [stage, setStage] = useState<Stage>('password');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hint, setHint] = useState('');
  const [pending, setPending] = useState<any>(null); // OTP session waiting for the password change
  const [next1, setNext1] = useState('');
  const [next2, setNext2] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const send = () =>
    run(async () => {
      const r = await api<{ devOtp?: string }>('/auth/otp/request', {
        body: { mobile },
        auth: false,
      });
      setStage('otp');
      setHint(r.devOtp ? `Development mode — your OTP is ${r.devOtp}` : '');
    });
  const verify = () =>
    run(async () => {
      const d = await api<any>('/auth/otp/verify', {
        body: { mobile, otp, device: DEVICE() },
        auth: false,
      });
      if (d.mustChangePassword) {
        setPending(d);
        setStage('setup');
      } else await completeLogin(d);
    });
  const passwordLogin = () =>
    run(async () => {
      // System Admin credentials typed here continue into the platform console.
      try {
        const p = await papi<any>('/auth/password', { body: { username, password }, auth: false });
        platformSession.set({ accessToken: p.accessToken, refreshToken: p.refreshToken });
        window.location.assign('/platform');
        return;
      } catch {
        /* not a system admin: normal hostel login below */
      }
      const d = await api<any>('/auth/password/login', {
        body: { username, password, device: DEVICE() },
        auth: false,
      });
      await completeLogin(d);
    });
  const setOwnPassword = () =>
    run(async () => {
      // the OTP session may only call /auth/* until the password is replaced
      sessionStore.set({ accessToken: pending.accessToken, refreshToken: pending.refreshToken });
      await api('/auth/password/change', {
        body: { currentPassword: pending.credentials.temporaryPassword, newPassword: next1 },
      });
      await completeLogin(pending);
    });

  const Err = () =>
    err ? (
      <p className="mb-3 text-xs text-danger" role="alert">
        {err}
      </p>
    ) : null;
  return (
    <div className="grid min-h-screen place-items-center bg-page p-4">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded bg-primary text-white">
            <Icon name="bed" size={26} />
          </div>
          <h4 className="text-lg">Welcome to HMS</h4>
          <p className="text-muted">
            {stage === 'setup'
              ? 'Set your own password'
              : stage === 'password'
                ? 'Sign in with your username'
                : 'Sign in with your mobile number'}
          </p>
        </div>

        {stage === 'password' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void passwordLogin();
            }}
          >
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
            <Err />
            <button
              className="btn-primary w-full"
              disabled={busy || username.trim().length < 3 || !password}
            >
              {busy ? <Spinner /> : 'Sign in'}
            </button>
            <button
              type="button"
              className="btn-light mt-2 w-full"
              onClick={() => {
                setStage('mobile');
                setErr('');
              }}
            >
              First time here, or forgot password? Use mobile + OTP
            </button>
          </form>
        )}

        {stage === 'mobile' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <Field label="Mobile number" required>
              <input
                className="input"
                inputMode="tel"
                autoFocus
                placeholder="10-digit mobile or +91…"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
              />
            </Field>
            <Err />
            <button className="btn-primary w-full" disabled={busy || mobile.trim().length < 10}>
              {busy ? <Spinner /> : 'Send OTP'}
            </button>
            <button
              type="button"
              className="btn-light mt-2 w-full"
              onClick={() => {
                setStage('password');
                setErr('');
              }}
            >
              I already have a username
            </button>
          </form>
        )}

        {stage === 'otp' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <p className="mb-3 text-muted">
              Enter the 6-digit code sent to <b className="text-ink">{mobile}</b>
            </p>
            {hint && <p className="mb-3 rounded bg-warning/15 p-2 text-xs text-ink">{hint}</p>}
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
            <Err />
            <button className="btn-primary w-full" disabled={busy || otp.length !== 6}>
              {busy ? <Spinner /> : 'Verify & continue'}
            </button>
            <button
              type="button"
              className="btn-light mt-2 w-full"
              onClick={() => {
                setStage('mobile');
                setOtp('');
                setErr('');
              }}
            >
              Change number
            </button>
          </form>
        )}

        {stage === 'setup' && pending && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void setOwnPassword();
            }}
          >
            <div
              className="mb-4 rounded border border-line bg-page p-3 text-sm"
              data-testid="credentials"
            >
              <p className="mb-1 font-semibold">Your sign-in details</p>
              <p>
                Username:{' '}
                <b className="font-mono" data-testid="gen-username">
                  {pending.credentials.username}
                </b>
              </p>
              <p>
                System password:{' '}
                <b className="font-mono" data-testid="gen-password">
                  {pending.credentials.temporaryPassword}
                </b>
              </p>
              <p className="mt-2 text-xs text-muted">
                Note the username now. The system password is shown only once and works only to set
                your own password below.
              </p>
            </div>
            <Field label="New password" required>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                autoFocus
                value={next1}
                onChange={(e) => setNext1(e.target.value)}
              />
              <span className="mt-1 block text-xs text-muted">
                At least 12 characters with an upper-case letter, a lower-case letter and a digit.
              </span>
            </Field>
            <Field label="Confirm new password" required>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={next2}
                onChange={(e) => setNext2(e.target.value)}
              />
            </Field>
            <Err />
            <button
              className="btn-primary w-full"
              disabled={busy || !strong(next1) || next1 !== next2}
            >
              {busy ? <Spinner /> : 'Save password & continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
