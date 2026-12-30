import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { ErrorState, Field, PageHeader, Skeleton, errMsg } from '../../components/ui/Common';

export default function OrgProfile() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['org-profile'],
    queryFn: () => api<any>('/organizations/current'),
  });
  const [v, setV] = useState<any>({});
  useEffect(() => {
    if (q.data) setV(q.data);
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      api('/organizations/current', {
        method: 'PATCH',
        body: Object.fromEntries(
          ['name', 'email', 'phone', 'address', 'city', 'state', 'pincode']
            .map((k) => [k, v[k] || null])
            .filter(([k, x]) => (k === 'name' ? !!x : true)),
        ),
      }),
    onSuccess: () => {
      toast('success', 'Organization updated');
      void qc.invalidateQueries({ queryKey: ['org-profile'] });
    },
    onError: (e) => toast('error', errMsg(e)),
  });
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
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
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
              <button className="btn-primary mt-4" disabled={save.isPending || !v.name}>
                {save.isPending ? 'Saving…' : 'Save changes'}
              </button>
            )}
          </form>
        )}
      </div>
    </>
  );
}
