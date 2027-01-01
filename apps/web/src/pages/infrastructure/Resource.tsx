import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import { useOptions } from '../../hooks/useOptions';
import { invalidateOptions } from '../../slices/options/reducer';
import {
  createResource,
  deleteResource,
  fetchResource,
  updateResource,
} from '../../slices/resource/thunk';
import { selectResource } from '../../slices/resource/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';

export type Opt = { value: string; label: string };
export interface FieldDef {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'textarea' | 'date';
  required?: boolean;
  hint?: string;
  options?: Opt[];
  remote?: {
    path: string;
    label: (r: any) => string;
    filter?: (r: any, form: Record<string, any>) => boolean;
  };
  createOnly?: boolean;
  min?: number;
  max?: number;
  step?: string;
}
export interface Column {
  label: string;
  render: (r: any) => ReactNode;
  right?: boolean;
}
export interface ResourceProps {
  title: string;
  trail?: string[];
  perm: string;
  path: string;
  singular: string;
  columns: Column[];
  fields: FieldDef[];
  blank: Record<string, any>;
  toForm: (r: any) => Record<string, any>;
  toBody: (f: Record<string, any>, isNew: boolean) => Record<string, any>;
  filters?: {
    key: string;
    label: string;
    remote?: { path: string; label: (r: any) => string };
    options?: Opt[];
  }[];
  rowActions?: (r: any, refresh: () => void) => ReactNode;
  headerActions?: (refresh: () => void) => ReactNode;
  readOnlyAdd?: boolean;
  deleteHint?: string;
  searchable?: boolean;
}
export const statusTone = (s: string) =>
  (
    ({
      active: 'success',
      available: 'success',
      occupied: 'danger',
      reserved: 'warning',
      maintenance: 'warning',
      inactive: 'muted',
    }) as Record<string, any>
  )[s] || 'muted';

export { useOptions } from '../../hooks/useOptions';
function RemoteSelect({
  f,
  form,
  set,
}: {
  f: FieldDef;
  form: Record<string, any>;
  set: (v: string) => void;
}) {
  const { rows, loading } = useOptions(f.remote!.path, f.remote!.label);
  const shown = f.remote!.filter ? rows.filter((r) => f.remote!.filter!(r, form)) : rows;
  return (
    <Select
      className="input"
      value={form[f.key] ?? ''}
      disabled={loading}
      onChange={(e) => set(e.target.value)}
    >
      <option value="">Select…</option>
      {shown.map((r) => (
        <option key={r.id} value={r.id}>
          {f.remote!.label(r)}
        </option>
      ))}
    </Select>
  );
}
export function FieldInput({
  f,
  form,
  setForm,
}: {
  f: FieldDef;
  form: Record<string, any>;
  setForm: (v: Record<string, any>) => void;
}) {
  const set = (v: any) => setForm({ ...form, [f.key]: v });
  return (
    <Field label={f.label} required={f.required}>
      {f.remote ? (
        <RemoteSelect f={f} form={form} set={set} />
      ) : f.type === 'select' ? (
        <Select className="input" value={form[f.key] ?? ''} onChange={(e) => set(e.target.value)}>
          {f.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : f.type === 'textarea' ? (
        <textarea
          className="input"
          rows={2}
          value={form[f.key] ?? ''}
          onChange={(e) => set(e.target.value)}
        />
      ) : (
        <input
          className="input"
          type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
          min={f.min}
          max={f.max}
          step={f.step}
          value={form[f.key] ?? ''}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {f.hint && <span className="mt-1 block text-xs text-muted">{f.hint}</span>}
    </Field>
  );
}

export default function Resource(p: ResourceProps) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [flt, setFlt] = useState<Record<string, string>>({});
  const q = useAppSelector(selectResource(p.path));
  const fltKey = JSON.stringify(flt);
  const load = useCallback(
    () =>
      void dispatch(
        fetchResource({ path: p.path, params: { page, limit: pageSize, q: search, ...flt } }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispatch, p.path, pageSize, page, search, fltKey],
  );
  useEffect(() => load(), [load]);
  const refresh = () => {
    load();
    dispatch(invalidateOptions(undefined));
  };
  useEffect(() => {
    const f = () => refresh();
    window.addEventListener('res-refresh', f);
    return () => window.removeEventListener('res-refresh', f);
  });
  const [form, setForm] = useState<any>(null);
  const [row, setRow] = useState<any>(null);
  const [v, setV] = useState<Record<string, any>>(p.blank);
  const [del, setDel] = useState<any>(null);
  const open = (r: any | 'new') => {
    setRow(r);
    setForm(true);
    setV(r === 'new' ? p.blank : p.toForm(r));
  };
  const isNew = row === 'new';
  const save = useAction(
    () =>
      isNew
        ? dispatch(createResource({ path: p.path, body: p.toBody(v, true) })).unwrap()
        : dispatch(updateResource({ path: p.path, id: row.id, body: p.toBody(v, false) })).unwrap(),
    {
      onSuccess: () => {
        toast('success', `${p.singular} saved`);
        setForm(null);
        refresh();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  const missing = p.fields.some(
    (f) => f.required && (!(isNew || !f.createOnly) ? false : String(v[f.key] ?? '').trim() === ''),
  );
  const fields = p.fields.filter((f) => isNew || !f.createOnly);
  return (
    <>
      <PageHeader
        title={p.title}
        trail={p.trail ?? ['Infrastructure']}
        actions={
          <>
            {p.headerActions?.(refresh)}
            {!p.readOnlyAdd && can(`${p.perm}.add`) && (
              <button className="btn-primary" onClick={() => open('new')}>
                <Icon name="plus" size={14} />
                Add {p.singular.toLowerCase()}
              </button>
            )}
          </>
        }
      />
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          {p.searchable !== false && (
            <input
              className="input max-w-xs"
              placeholder="Search…"
              aria-label="Search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          )}
          {p.filters?.map((f) => (
            <Filter
              key={f.key}
              f={f}
              value={flt[f.key] ?? ''}
              onChange={(x) => {
                setFlt({ ...flt, [f.key]: x });
                setPage(1);
              }}
            />
          ))}
        </div>
        {!q || q.status === 'idle' || (q.status === 'loading' && !q.data.meta) ? (
          <Skeleton />
        ) : q.status === 'error' && !q.data.meta ? (
          <ErrorState error={q.error} retry={load} />
        ) : !q.data.rows.length ? (
          <Empty
            title={`No ${p.title.toLowerCase()} found`}
            hint={
              can(`${p.perm}.add`) && !p.readOnlyAdd
                ? `Use “Add ${p.singular.toLowerCase()}” to create one.`
                : undefined
            }
          />
        ) : (
          <>
            <Grid
              label={p.title}
              rows={q.data.rows}
              columns={[
                ...p.columns.map((c, i) => ({
                  key: `c${i}`,
                  title: c.label,
                  align: c.right ? ('right' as const) : undefined,
                  sortable: false,
                  render: (r: any) => c.render(r),
                })),
                {
                  key: '_actions',
                  title: 'Actions',
                  align: 'right' as const,
                  sortable: false,
                  fixed: 'right' as const,
                  minWidth: 140,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      {p.rowActions?.(r, refresh)}
                      {can(`${p.perm}.edit`) && (
                        <button
                          className="btn-light btn-sm"
                          aria-label={`Edit ${p.singular}`}
                          onClick={() => open(r)}
                        >
                          <Icon name="edit" size={13} />
                        </button>
                      )}
                      {can(`${p.perm}.delete`) && (
                        <button
                          className="btn-light btn-sm text-danger"
                          aria-label={`Delete ${p.singular}`}
                          onClick={() => setDel(r)}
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
        title={`${isNew ? 'Add' : 'Edit'} ${p.singular.toLowerCase()}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={save.isPending || missing}
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Spinner /> : 'Save'}
            </button>
          </>
        }
      >
        <div className="grid gap-x-3 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <FieldInput f={f} form={v} setForm={setV} />
            </div>
          ))}
        </div>
      </Modal>
      <DeleteDialog
        target={
          del ? { id: del.id, name: String(del?.name ?? del?.room_no ?? del?.bed_no ?? '') } : null
        }
        entity={p.perm}
        singular={p.singular.toLowerCase()}
        onDelete={(id) => dispatch(deleteResource({ path: p.path, id })).unwrap()}
        onDeleted={() => {
          toast('success', `${p.singular} deleted`);
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
function Filter({
  f,
  value,
  onChange,
}: {
  f: NonNullable<ResourceProps['filters']>[number];
  value: string;
  onChange: (v: string) => void;
}) {
  const remote = useOptions(f.remote?.path ?? '/hostels', f.remote?.label ?? ((r: any) => r.name));
  const opts = f.options ?? (f.remote ? remote.opts : []);
  return (
    <Select
      className="input max-w-[200px]"
      aria-label={f.label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">All {f.label.toLowerCase()}</option>
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
