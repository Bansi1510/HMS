import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Field, Spinner, errMsg } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

export default function Login() {
  const { completeLogin } = useAuth();
  const [step, setStep] = useState<'mobile' | 'otp'>('mobile');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hint, setHint] = useState('');

  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = await api<{ devOtp?: string }>('/auth/otp/request', {
        body: { mobile },
        auth: false,
      });
      setStep('otp');
      setHint(r.devOtp ? `Development mode — your OTP is ${r.devOtp}` : '');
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
      const d = await api<any>('/auth/otp/verify', {
        body: {
          mobile,
          otp,
          device: { id: navigator.userAgent.slice(0, 90), name: 'Web browser', platform: 'web' },
        },
        auth: false,
      });
      await completeLogin(d);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-page p-4">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded bg-primary text-white">
            <Icon name="bed" size={26} />
          </div>
          <h4 className="text-lg">Welcome to HMS</h4>
          <p className="text-muted">Sign in with your mobile number</p>
        </div>
        {step === 'mobile' ? (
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
            {err && (
              <p className="mb-3 text-xs text-danger" role="alert">
                {err}
              </p>
            )}
            <button className="btn-primary w-full" disabled={busy || mobile.trim().length < 10}>
              {busy ? <Spinner /> : 'Send OTP'}
            </button>
          </form>
        ) : (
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
            {err && (
              <p className="mb-3 text-xs text-danger" role="alert">
                {err}
              </p>
            )}
            <button className="btn-primary w-full" disabled={busy || otp.length !== 6}>
              {busy ? <Spinner /> : 'Verify & sign in'}
            </button>
            <button
              type="button"
              className="btn-light mt-2 w-full"
              onClick={() => {
                setStep('mobile');
                setOtp('');
                setErr('');
              }}
            >
              Change number
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
