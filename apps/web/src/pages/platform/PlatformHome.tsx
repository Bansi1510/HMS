import { useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createPlatformHostel,
  deletePlatformHostel,
  fetchPlatformHome,
  updatePlatformHostel,
} from '../../slices/platformHostel/thunk';
import { selectPlatformHome } from '../../slices/platformHostel/reducer';
import { fetchPlatformOrgOptions } from '../../slices/platformOrganization/thunk';
import { selectPlatformOrgOptions } from '../../slices/platformOrganization/reducer';
import { asQuery } from '../../service/platformQuery';
import { Icon } from '../../components/ui/Icon';
import { Meter } from '../../components/ui/Charts';
import { Modal } from '../../components/ui/Modal';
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

function HostelForm({
  edit,
  onClose,
  onSaved,
}: {
  edit: any | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const dispatch = useAppDispatch();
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
  useEffect(() => {
    if (!edit) void dispatch(fetchPlatformOrgOptions({ limit: 100, status: 'active' }));
  }, [dispatch, edit]);
  const orgs = asQuery(useAppSelector(selectPlatformOrgOptions), () => {});
  const [pending, setPending] = useState(false);
  const save = {
    isPending: pending,
    mutate: () => {
      const { organizationId, status, ...rest } = f;
      setPending(true);
      dispatch(
        edit
          ? updatePlatformHostel({ id: edit.id, body: { ...rest, status } })
          : createPlatformHostel({ organizationId, ...rest }),
      )
        .unwrap()
        .then(() => {
          toast('success', edit ? 'Hostel updated' : 'Hostel added');
          onSaved();
          onClose();
        })
        .catch((e) => {
          toast('error', errMsg(e));
          setPending(false);
        });
    },
  };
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
            <Select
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
            </Select>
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
            <Select className="input" aria-label="Type" value={f.type} onChange={set('type')}>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
              <option value="coed">Co-ed</option>
            </Select>
          </Field>
          {edit ? (
            <Field label="Status">
              <Select
                className="input"
                aria-label="Status"
                value={f.status}
                onChange={set('status')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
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

const TYPE_TONE: Record<string, string> = {
  boys: '#3b82f6',
  girls: '#ec4899',
  coed: '#8b5cf6',
};

function Info({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-xs text-muted">
      <Icon name={icon} size={14} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </li>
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
  const tone = TYPE_TONE[h.type] || '#6366f1';
  const usable = Math.max(0, (h.total_beds ?? 0) - (h.maintenance ?? 0));
  const pct = usable ? Math.round((((h.occupied ?? 0) + (h.reserved ?? 0)) / usable) * 100) : 0;
  const stats: [string, number, string][] = [
    ['Occupied', h.occupied ?? 0, '#10b981'],
    ['Reserved', h.reserved ?? 0, '#3b82f6'],
    ['Free', h.available ?? 0, '#a78bfa'],
    ['Repair', h.maintenance ?? 0, '#ef4444'],
  ];
  return (
    <div
      className="card flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
      data-testid="hostel-card"
      style={{ borderTop: `3px solid ${tone}` }}
    >
      <div
        className="flex items-center gap-3 p-4"
        style={{ background: `linear-gradient(90deg, ${tone}22, ${tone}05 75%)` }}
      >
        <span
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white shadow"
          style={{ background: `linear-gradient(135deg, ${tone}, ${tone}aa)` }}
        >
          <Icon name="lucide:building-2" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-heading">{h.name}</p>
          <p className="truncate text-xs text-muted">
            {h.code} · {h.organization_name}
          </p>
        </div>
        <Badge tone={active ? 'success' : 'warning'}>{active ? 'active' : 'inactive'}</Badge>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between text-xs">
          <span
            className="rounded-full px-2 py-0.5 font-medium capitalize"
            style={{ background: `${tone}1f`, color: tone }}
          >
            {h.type}
          </span>
          <span className="text-muted">
            <b className="text-heading">{h.total_beds ?? 0}</b> beds
          </span>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-[11px] text-muted">
            <span>Occupancy</span>
            <b className="text-heading">{pct}%</b>
          </div>
          <Meter pct={pct} color={pct >= 90 ? '#ef4444' : pct >= 70 ? '#f59e0b' : '#10b981'} />
        </div>
        <div className="grid grid-cols-4 gap-1 text-center">
          {stats.map(([l, n, c]) => (
            <div key={l} className="rounded-md py-1" style={{ background: `${c}14` }}>
              <p className="text-sm font-semibold" style={{ color: c }}>
                {n}
              </p>
              <p className="text-[10px] text-muted">{l}</p>
            </div>
          ))}
        </div>
        <ul className="space-y-1">
          {h.branch_name && <Info icon="lucide:git-branch">{h.branch_name}</Info>}
          {h.phone && <Info icon="lucide:phone">{h.phone}</Info>}
          {h.email && <Info icon="lucide:mail">{h.email}</Info>}
          {h.address && <Info icon="lucide:map-pin">{h.address}</Info>}
          {h.created_at && (
            <Info icon="lucide:calendar">
              Created {new Date(h.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </Info>
          )}
        </ul>
      </div>
      {canManage && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
          <button
            className="btn-primary btn-sm btn-icon"
            aria-label={`Mock login to ${h.name}`}
            title="Mock login"
            disabled={!active || go.isPending}
            onClick={() => go.mutate({ hostelId: h.id })}
          >
            {go.isPending ? <Spinner /> : <Icon name="key" size={16} />}
          </button>
          <button
            className="btn-light btn-sm btn-icon"
            aria-label={`Edit ${h.name}`}
            title="Edit"
            onClick={onEdit}
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            className="btn-light btn-sm btn-icon text-danger"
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
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ edit: any | null } | null>(null);
  const [del, setDel] = useState<any | null>(null);
  const canManage = admin.role === 'super_admin';
  const load = () => void dispatch(fetchPlatformHome({ page, limit: 24, q: search }));
  useEffect(load, [dispatch, page, search]);
  const q = asQuery(useAppSelector(selectPlatformHome), load, true);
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 min-[1700px]:grid-cols-5">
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
      {form && <HostelForm edit={form.edit} onClose={() => setForm(null)} onSaved={load} />}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.name ?? '') } : null}
        entity={'hostel'}
        singular={'hostel'}
        platform
        onDelete={(id) => dispatch(deletePlatformHostel(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Hostel deleted');
          load();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
