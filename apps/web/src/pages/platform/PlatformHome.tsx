import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { qs } from '../../lib/api';
import { Icon } from '../../components/ui/Icon';
import { Confirm, Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { usePlatform } from './PlatformApp';
import { useLogin } from './EnterOrganization';

interface Form {
  organizationId: string;
  name: string;
  code: string;
  type: 'boys' | 'girls' | 'coed';
  address: string;
  phone: string;
  email: string;
  status: 'active' | 'inactive';
}
const EMPTY: Form = {
  organizationId: '',
  name: '',
  code: '',
  type: 'coed',
  address: '',
  phone: '',
  email: '',
  status: 'active',
};

function HostelForm({ edit, onClose }: { edit: any | null; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(
    edit
      ? {
          organizationId: edit.organization_id,
          name: edit.name,
          code: edit.code,
          type: edit.type,
          address: edit.address || '',
          phone: edit.phone || '',
          email: edit.email || '',
          status: edit.status,
        }
      : EMPTY,
  );
  const orgs = useQuery({
    queryKey: ['p-org-options'],
    queryFn: () => papi<any>(`/organizations${qs({ limit: 100, status: 'active' })}`),
    enabled: !edit,
  });
  const save = useMutation({
    mutationFn: () => {
      const { organizationId, status, ...rest } = f;
      return edit
        ? papi(`/hostels/${edit.id}`, { method: 'PATCH', body: { ...rest, status } })
        : papi('/hostels', { method: 'POST', body: { organizationId, ...rest } });
    },
    onSuccess: () => {
      toast('success', edit ? 'Hostel updated' : 'Hostel added');
      void qc.invalidateQueries({ queryKey: ['p-home'] });
      onClose();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const set = (k: keyof Form) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  const valid = f.name.trim() && f.code.trim() && (edit || f.organizationId);
  return (
    <Modal
      open
      onClose={onClose}
      title={edit ? `Edit hostel — ${edit.name}` : 'Add new hostel'}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Spinner /> : edit ? 'Save changes' : 'Add hostel'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
      >
        {!edit && (
          <Field label="Organization" required>
            <select
              className="input"
              aria-label="Organization"
              value={f.organizationId}
              onChange={set('organizationId')}
            >
              <option value="">{orgs.isLoading ? 'Loading…' : 'Select organization'}</option>
              {(orgs.data?.rows ?? []).map((o: any) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label="Hostel name" required>
            <input
              className="input"
              aria-label="Hostel name"
              value={f.name}
              onChange={set('name')}
            />
          </Field>
          <Field label="Code" required>
            <input
              className="input"
              aria-label="Code"
              maxLength={30}
              value={f.code}
              onChange={set('code')}
            />
          </Field>
          <Field label="Type" required>
            <select className="input" aria-label="Type" value={f.type} onChange={set('type')}>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
              <option value="coed">Co-ed</option>
            </select>
          </Field>
          {edit ? (
            <Field label="Status">
              <select
                className="input"
                aria-label="Status"
                value={f.status}
                onChange={set('status')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
          ) : (
            <Field label="Phone">
              <input className="input" aria-label="Phone" value={f.phone} onChange={set('phone')} />
            </Field>
          )}
          {edit && (
            <Field label="Phone">
              <input className="input" aria-label="Phone" value={f.phone} onChange={set('phone')} />
            </Field>
          )}
          <Field label="Email">
            <input
              className="input"
              type="email"
              aria-label="Email"
              value={f.email}
              onChange={set('email')}
            />
          </Field>
        </div>
        <Field label="Address">
          <textarea
            className="input"
            rows={2}
            aria-label="Address"
            value={f.address}
            onChange={set('address')}
          />
        </Field>
      </form>
    </Modal>
  );
}

function HostelCard({
  h,
  canManage,
  onEdit,
  onDelete,
}: {
  h: any;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const go = useLogin(h.organization_id);
  const active = h.status === 'active' && h.organization_status === 'active';
  return (
    <div className="card flex flex-col gap-3 p-4" data-testid="hostel-card">
      <div className="min-w-0">
        <p className="truncate font-semibold text-heading">{h.name}</p>
        <p className="truncate text-xs text-muted">
          {h.code} · {h.organization_name}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={active ? 'success' : 'warning'}>{active ? 'active' : 'inactive'}</Badge>
        <span className="capitalize text-muted">{h.type}</span>
        <span className="text-muted">· {h.total_beds ?? 0} beds</span>
      </div>
      {canManage && (
        <div className="flex gap-2 border-t border-line pt-3">
          <button
            className="btn-primary btn-sm flex-1"
            aria-label={`Mock login to ${h.name}`}
            title="Mock login"
            disabled={!active || go.isPending}
            onClick={() => go.mutate({ hostelId: h.id })}
          >
            {go.isPending ? <Spinner /> : <Icon name="key" size={16} />}
            Mock login
          </button>
          <button
            className="btn-light btn-sm"
            aria-label={`Edit ${h.name}`}
            title="Edit"
            onClick={onEdit}
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            className="btn-light btn-sm text-danger"
            aria-label={`Delete ${h.name}`}
            title="Delete"
            onClick={onDelete}
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Super Admin landing page: every hostel as a card with mock login / edit / delete, plus "Add new hostel". */
export default function PlatformHome() {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ edit: any | null } | null>(null);
  const [del, setDel] = useState<any | null>(null);
  const canManage = admin.role === 'super_admin';
  const q = useQuery({
    queryKey: ['p-home', page, search],
    queryFn: () => papi<any>(`/hostels${qs({ page, limit: 24, q: search })}`),
    placeholderData: (p) => p,
  });
  const remove = useMutation({
    mutationFn: (id: string) => papi(`/hostels/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('success', 'Hostel deleted');
      setDel(null);
      void qc.invalidateQueries({ queryKey: ['p-home'] });
    },
    onError: (e) => {
      toast('error', errMsg(e));
      setDel(null);
    },
  });
  return (
    <>
      <PageHeader
        title="Hostels"
        actions={
          canManage && (
            <button className="btn-primary" onClick={() => setForm({ edit: null })}>
              <Icon name="plus" size={16} />
              Add new hostel
            </button>
          )
        }
      />
      <input
        className="input mb-4 max-w-sm"
        placeholder="Search hostel, code or organization…"
        aria-label="Search hostels"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
      />
      {q.isLoading ? (
        <Skeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : !q.data.rows.length ? (
        <Empty title="No hostels found" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {q.data.rows.map((h: any) => (
              <HostelCard
                key={h.id}
                h={h}
                canManage={canManage}
                onEdit={() => setForm({ edit: h })}
                onDelete={() => setDel(h)}
              />
            ))}
          </div>
          <Pagination
            page={q.data.meta.page}
            limit={q.data.meta.limit}
            total={q.data.meta.total}
            onPage={setPage}
          />
        </>
      )}
      {form && <HostelForm edit={form.edit} onClose={() => setForm(null)} />}
      <Confirm
        open={!!del}
        danger
        title="Delete hostel"
        message={`Delete "${del?.name}" (${del?.code})? A hostel that still has buildings cannot be deleted.`}
        confirmText="Delete"
        busy={remove.isPending}
        onConfirm={() => del && remove.mutate(del.id)}
        onClose={() => setDel(null)}
      />
    </>
  );
}
