import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '../../store/hooks';
import { createOrganization } from '../../slices/auth/thunk';
import { useAuth } from '../../lib/auth';
import { Field, Spinner, errMsg } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

export default function NewOrganization({ standalone }: { standalone?: boolean }) {
  const { completeLogin, logout, organizations, switchOrganization } = useAuth();
  const nav = useNavigate();
  const dispatch = useAppDispatch();
  const [f, setF] = useState({ name: '', city: '', state: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim()));
      const r = await dispatch(createOrganization(body)).unwrap();
      await completeLogin({ ...r, activeOrganizationId: r.organization.id });
      nav('/');
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <div className={standalone ? 'grid min-h-screen place-items-center bg-page p-4' : ''}>
      <div className="card mx-auto w-full max-w-lg p-8">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded bg-primary text-white">
            <Icon name="building" size={26} />
          </div>
          <h4 className="text-lg">
            {standalone ? 'Set up your organization' : 'Create a new organization'}
          </h4>
          <p className="text-muted">You will become the Owner with full access.</p>
        </div>
        {standalone && organizations.length > 0 && (
          <div className="mb-5">
            <div className="label">Or continue with an existing organization</div>
            {organizations.map((o) => (
              <button
                key={o.organizationId}
                className="btn-light mb-2 w-full justify-between"
                onClick={() => void switchOrganization(o.organizationId).then(() => nav('/'))}
              >
                {o.name}
                <Icon name="chevron-right" size={14} />
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label="Organization / hostel group name" required>
            <input
              className="input"
              value={f.name}
              onChange={set('name')}
              maxLength={200}
              autoFocus
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City">
              <input className="input" value={f.city} onChange={set('city')} />
            </Field>
            <Field label="State">
              <input className="input" value={f.state} onChange={set('state')} />
            </Field>
          </div>
          <Field label="Contact phone">
            <input className="input" value={f.phone} onChange={set('phone')} />
          </Field>
          {err && (
            <p className="mb-3 text-xs text-danger" role="alert">
              {err}
            </p>
          )}
          <button className="btn-primary w-full" disabled={busy || !f.name.trim()}>
            {busy ? <Spinner /> : 'Create organization'}
          </button>
        </form>
        {standalone && (
          <button className="btn-light mt-3 w-full" onClick={() => void logout()}>
            Logout
          </button>
        )}
      </div>
    </div>
  );
}
