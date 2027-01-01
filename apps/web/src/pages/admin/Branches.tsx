import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { deleteBranch, fetchBranches, saveBranch } from '../../slices/branch/thunk';
import { selectBranches } from '../../slices/branch/reducer';
import { firstLoad, useAction } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Empty, ErrorState, Field, PageHeader, Skeleton } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

interface Branch {
  id: string;
  code: string;
  name: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  address?: string;
  pincode?: string;
  status: 'active' | 'inactive';
}
const blank = {
  code: '',
  name: '',
  city: '',
  state: '',
  phone: '',
  email: '',
  address: '',
  pincode: '',
};
export default function Branches() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const q = useAppSelector(selectBranches);
  const load = useCallback(
    () => void dispatch(fetchBranches({ page, limit: pageSize, q: search })),
    [dispatch, pageSize, page, search],
  );
  useEffect(load, [load]);
  const [form, setForm] = useState<Branch | 'new' | null>(null);
  const [v, setV] = useState<any>(blank);
  const [del, setDel] = useState<Branch | null>(null);
  const done = load;
  const open = (b: Branch | 'new') => {
    setForm(b);
    setV(
      b === 'new'
        ? blank
        : { ...blank, ...Object.fromEntries(Object.entries(b).map(([k, x]) => [k, x ?? ''])) },
    );
  };
  const save = useAction();
  const doSave = () => {
    {
      const body = Object.fromEntries(
        Object.entries({
          code: v.code,
          name: v.name,
          city: v.city,
          state: v.state,
          phone: v.phone,
          email: v.email || undefined,
          address: v.address,
          pincode: v.pincode,
        }).filter(([, x]) => x !== '' && x !== undefined),
      );
      save.run(saveBranch({ id: form === 'new' ? undefined : (form as Branch).id, body }), () => {
        toast('success', 'Branch saved');
        setForm(null);
        done();
      });
    }
  };
  const f = (k: string) => ({
    value: v[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }),
  });
  return (
    <>
      <PageHeader
        title="Branches"
        trail={['Administration']}
        actions={
          can('branch.add') && (
            <button className="btn-primary" onClick={() => open('new')}>
              <Icon name="plus" size={14} />
              Add branch
            </button>
          )
        }
      />
      <div className="card">
        <div className="border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search name or code…"
            aria-label="Search branches"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {firstLoad(q, !!q.data.meta) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={load} />
        ) : !q.data.rows.length ? (
          <Empty title="No branches found" />
        ) : (
          <>
            <Grid
              label="Branches"
              rows={q.data.rows}
              columns={[
                { key: 'code', title: 'Code', width: 110 },
                {
                  key: 'name',
                  title: 'Name',
                  minWidth: 160,
                  render: (b: any) => <span className="font-medium text-heading">{b.name}</span>,
                },
                { key: 'city', title: 'City' },
                { key: 'phone', title: 'Phone' },
                {
                  key: 'status',
                  title: 'Status',
                  width: 110,
                  render: (b: any) => (
                    <Badge tone={b.status === 'active' ? 'success' : 'muted'}>{b.status}</Badge>
                  ),
                },
                {
                  key: '_actions',
                  title: 'Actions',
                  align: 'right',
                  sortable: false,
                  fixed: 'right',
                  width: 120,
                  render: (b: any) => (
                    <div className="flex justify-end gap-1">
                      {can('branch.edit') && (
                        <button
                          className="btn-light btn-sm"
                          aria-label="Edit"
                          onClick={() => open(b)}
                        >
                          <Icon name="edit" size={13} />
                        </button>
                      )}
                      {can('branch.delete') && (
                        <button
                          className="btn-light btn-sm text-danger"
                          aria-label="Delete"
                          onClick={() => setDel(b)}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      )}
                    </div>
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
          </>
        )}
      </div>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form === 'new' ? 'Add branch' : 'Edit branch'}
        footer={
          <>
            <button className="btn-light" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={save.pending || !v.code.trim() || !v.name.trim()}
              onClick={doSave}
            >
              Save
            </button>
          </>
        }
      >
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label="Code" required>
            <input className="input" {...f('code')} maxLength={30} />
          </Field>
          <Field label="Name" required>
            <input className="input" {...f('name')} />
          </Field>
          <Field label="City">
            <input className="input" {...f('city')} />
          </Field>
          <Field label="State">
            <input className="input" {...f('state')} />
          </Field>
          <Field label="Phone">
            <input className="input" {...f('phone')} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" {...f('email')} />
          </Field>
          <Field label="Pincode">
            <input className="input" {...f('pincode')} />
          </Field>
        </div>
        <Field label="Address">
          <input className="input" {...f('address')} />
        </Field>
      </Modal>
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.name ?? '') } : null}
        entity={'branch'}
        singular={'branch'}
        onDelete={(id) => dispatch(deleteBranch(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Branch deleted');
          done();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
