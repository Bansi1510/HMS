import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchOrgProfile, saveOrgProfile } from '../../slices/orgProfile/thunk';
import { selectOrgProfile } from '../../slices/orgProfile/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { ErrorState, Field, PageHeader, Skeleton } from '../../components/ui/Common';

export default function OrgProfile() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectOrgProfile);
  useEffect(() => {
    void dispatch(fetchOrgProfile());
  }, [dispatch]);
  const [v, setV] = useState<any>({});
  useEffect(() => {
    if (q.data) setV(q.data);
  }, [q.data]);
  const save = useAction();
  const doSave = () =>
    save.run(
      saveOrgProfile(
        Object.fromEntries(
          ['name', 'email', 'phone', 'address', 'city', 'state', 'pincode']
            .map((k) => [k, v[k] || null])
            .filter(([k, x]) => (k === 'name' ? !!x : true)),
        ),
      ),
      () => {
        toast('success', 'Organization updated');
        void dispatch(fetchOrgProfile());
      },
    );
  const edit = can('organization.edit');
  const f = (k: string) => ({
    value: v[k] ?? '',
    disabled: !edit,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }),
  });
  return (
    <>
      <PageHeader title="Organization Profile" trail={['Administration']} />
      <div className="card max-w-3xl p-5">
        {firstLoad(q, !!q.data) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              doSave();
            }}
          >
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field label="Organization name" required>
                <input className="input" {...f('name')} />
              </Field>
              <Field label="Email">
                <input className="input" type="email" {...f('email')} />
              </Field>
              <Field label="Phone">
                <input className="input" {...f('phone')} />
              </Field>
              <Field label="Pincode">
                <input className="input" {...f('pincode')} />
              </Field>
              <Field label="City">
                <input className="input" {...f('city')} />
              </Field>
              <Field label="State">
                <input className="input" {...f('state')} />
              </Field>
            </div>
            <Field label="Address">
              <input className="input" {...f('address')} />
            </Field>
            <div className="text-xs text-muted">
              Slug: {v.slug} · Timezone: {v.timezone} · Currency: {v.currency}
            </div>
            {edit && (
              <button className="btn-primary mt-4" disabled={save.pending || !v.name}>
                {save.pending ? 'Saving…' : 'Save changes'}
              </button>
            )}
          </form>
        )}
      </div>
    </>
  );
}
