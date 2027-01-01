import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { createVendor, deleteVendor, fetchVendors, updateVendor } from '../../slices/vendor/thunk';
import { selectVendors } from '../../slices/vendor/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { Bar } from './shared';

const blank = {
  id: '',
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  gstin: '',
  address: '',
  isActive: true,
};

export default function Vendors() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [active, setActive] = useState('1');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [form, setForm] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const q = useAppSelector(selectVendors);
  useEffect(() => setPage(1), [active, search]);
  const refresh = useCallback(() => {
    void dispatch(fetchVendors({ active, q: search, page, limit: pageSize }));
  }, [dispatch, active, search, page, pageSize]);
  useEffect(refresh, [refresh]);
  const run = (p: Promise<any>, ok: string, after?: () => void) => {
    setBusy(true);
    p.then(() => {
      toast('success', ok);
      after?.();
      refresh();
    })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };
  const set = (k: string, v: any) => setForm((s: any) => ({ ...s, [k]: v }));
  const save = () => {
    const n = (v: string) => v.trim() || null;
    const body = {
      name: form.name.trim(),
      contactPerson: n(form.contactPerson),
      mobile: n(form.mobile),
      email: n(form.email),
      gstin: n(form.gstin),
      address: n(form.address),
      ...(form.id ? { isActive: form.isActive } : {}),
    };
    run(
      dispatch(form.id ? updateVendor({ id: form.id, body }) : createVendor(body)).unwrap(),
      'Vendor saved',
      () => setForm(null),
    );
  };
  return (
    <>
      <PageHeader
        title="Vendors"
        trail={['Inventory']}
        actions={
          can('vendor.add') ? (
            <button className="btn-primary" onClick={() => setForm({ ...blank })}>
              New vendor
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>
          <Select
            className="input max-w-[11rem]"
            aria-label="Vendor status"
            value={active}
            onChange={(e) => setActive(e.target.value)}
          >
            <option value="">All vendors</option>
            <option value="1">Active</option>
            <option value="0">Inactive</option>
          </Select>
          <input
            className="input max-w-[16rem]"
            placeholder="Search name, contact, mobile…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty
            title="No vendors"
            hint={can('vendor.add') ? 'Add the suppliers you buy from.' : undefined}
          />
        ) : (
          <Grid
            label="Vendors"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    {can('vendor.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setForm({
                            ...blank,
                            id: r.id,
                            name: r.name,
                            contactPerson: r.contact_person || '',
                            mobile: r.mobile || '',
                            email: r.email || '',
                            gstin: r.gstin || '',
                            address: r.address || '',
                            isActive: r.is_active,
                          })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {can('vendor.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              { key: 'name', title: 'Vendor', minWidth: 180, render: (r: any) => <b>{r.name}</b> },
              {
                key: 'contact_person',
                title: 'Contact',
                render: (r: any) => r.contact_person || <span className="text-muted">—</span>,
              },
              {
                key: 'mobile',
                title: 'Mobile',
                render: (r: any) => r.mobile || <span className="text-muted">—</span>,
              },
              {
                key: 'email',
                title: 'Email',
                render: (r: any) => r.email || <span className="text-muted">—</span>,
              },
              {
                key: 'gstin',
                title: 'GSTIN',
                render: (r: any) => r.gstin || <span className="text-muted">—</span>,
              },
              {
                key: 'is_active',
                title: 'Status',
                render: (r: any) => (
                  <Badge tone={r.is_active ? 'success' : 'muted'}>
                    {r.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                ),
              },
            ]}
            paging={{
              onLimit: setPageSize,
              page: q.data.meta!.page,
              limit: q.data.meta!.limit,
              total: q.data.meta!.total,
              onPage: setPage,
            }}
          />
        )}
      </div>
      {form && (
        <Modal
          open
          wide
          title={form.id ? 'Edit vendor' : 'New vendor'}
          onClose={() => setForm(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || form.name.trim().length < 2}
                onClick={save}
              >
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Name" required>
              <input
                className="input"
                maxLength={120}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </Field>
            <Field label="Contact person">
              <input
                className="input"
                maxLength={120}
                value={form.contactPerson}
                onChange={(e) => set('contactPerson', e.target.value)}
              />
            </Field>
            <Field label="Mobile">
              <input
                className="input"
                maxLength={18}
                value={form.mobile}
                onChange={(e) => set('mobile', e.target.value)}
              />
            </Field>
            <Field label="Email">
              <input
                className="input"
                type="email"
                maxLength={160}
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
              />
            </Field>
            <Field label="GSTIN">
              <input
                className="input"
                maxLength={20}
                value={form.gstin}
                onChange={(e) => set('gstin', e.target.value)}
              />
            </Field>
            {form.id && (
              <Field label="Status">
                <Select
                  className="input"
                  aria-label="Vendor active"
                  value={form.isActive ? '1' : '0'}
                  onChange={(e) => set('isActive', e.target.value === '1')}
                >
                  <option value="1">Active</option>
                  <option value="0">Inactive</option>
                </Select>
              </Field>
            )}
          </div>
          <Field label="Address">
            <textarea
              className="input min-h-[4rem]"
              maxLength={500}
              value={form.address}
              onChange={(e) => set('address', e.target.value)}
            />
          </Field>
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.name ?? '') } : null}
        entity={'vendor'}
        singular={'vendor'}
        onDelete={(id) => dispatch(deleteVendor(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Vendor deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
