import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { Kpi } from '../../components/ui/Charts';
import { Icon } from '../../components/ui/Icon';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createAsset,
  deleteAsset,
  fetchAssetHistory,
  fetchAssetRefs,
  fetchAssets,
  fetchAssetsSummary,
  setAssetStatus,
  updateAsset,
} from '../../slices/asset/thunk';
import {
  selectAssetHistory,
  selectAssetRefs,
  selectAssets,
  selectAssetsSummary,
} from '../../slices/asset/reducer';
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
import { inr } from '../finance/shared';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  Bar,
  cap,
  invTone,
  label,
  useHostelPick,
  when,
} from './shared';

const blank = {
  id: '',
  hostelId: '',
  name: '',
  category: 'other',
  assetTag: '',
  serialNo: '',
  roomId: '',
  assignedStaffId: '',
  vendorId: '',
  purchaseDate: '',
  purchaseCost: '',
  warrantyUntil: '',
  notes: '',
  status: 'in_use',
};
const warrantyTone: Record<string, any> = {
  valid: 'success',
  expiring: 'warning',
  expired: 'danger',
};

export default function Assets() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [warranty, setWarranty] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [form, setForm] = useState<any>(null);
  const [change, setChange] = useState<any>(null);
  const [hist, setHist] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const q = useAppSelector(selectAssets);
  const sum = useAppSelector(selectAssetsSummary);
  const refs = useAppSelector(selectAssetRefs);
  const history = useAppSelector(selectAssetHistory);
  useEffect(() => setPage(1), [hostelId, status, category, warranty, search]);
  const refresh = useCallback(() => {
    void dispatch(
      fetchAssets({ hostelId, status, category, warranty, q: search, page, limit: pageSize }),
    );
    void dispatch(fetchAssetsSummary({ hostelId }));
  }, [dispatch, hostelId, status, category, warranty, search, page, pageSize]);
  useEffect(refresh, [refresh]);
  const refHostel = form?.hostelId || change?.hostelId;
  useEffect(() => {
    if (refHostel) void dispatch(fetchAssetRefs(refHostel));
  }, [dispatch, refHostel]);
  useEffect(() => {
    if (hist) void dispatch(fetchAssetHistory(hist.id));
  }, [dispatch, hist]);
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
    const body: Record<string, unknown> = {
      name: form.name.trim(),
      category: form.category,
      serialNo: n(form.serialNo),
      roomId: form.roomId || null,
      assignedStaffId: form.assignedStaffId || null,
      vendorId: form.vendorId || null,
      purchaseDate: form.purchaseDate || null,
      purchaseCost: form.purchaseCost || '0',
      warrantyUntil: form.warrantyUntil || null,
      notes: n(form.notes),
    };
    run(
      dispatch(
        form.id
          ? updateAsset({ id: form.id, body })
          : createAsset({
              ...body,
              hostelId: form.hostelId,
              status: form.status,
              ...(form.assetTag.trim() ? { assetTag: form.assetTag.trim() } : {}),
            }),
      ).unwrap(),
      'Asset saved',
      () => setForm(null),
    );
  };
  const by = sum.data?.by_status || {};
  const refOk = (h: string) => refs.hostelId === h;
  return (
    <>
      <PageHeader
        title="Assets"
        trail={['Inventory']}
        actions={
          can('asset.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setForm({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              New asset
            </button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="In use"
          value={by.in_use || 0}
          sub={`${sum.data?.total ?? 0} assets in total`}
          tone="bg-success/10 text-success"
          icon={<Icon name="check" size={22} />}
        />
        <Kpi
          label="Under repair"
          value={by.under_repair || 0}
          sub="Out of service"
          tone="bg-warning/15 text-warning"
          icon={<Icon name="wrench" size={22} />}
        />
        <Kpi
          label="Warranty"
          value={sum.data?.warranty_expiring ?? 0}
          sub={`expiring in 60 days · ${sum.data?.warranty_expired ?? 0} expired`}
          tone="bg-info/10 text-info"
          icon={<Icon name="alert" size={22} />}
        />
        <Kpi
          label="Purchase value"
          value={inr(sum.data?.total_cost || '0')}
          sub="Excluding disposed"
          tone="bg-primary/10 text-primary"
          icon={<Icon name="wallet" size={22} />}
        />
      </div>
      <div className="card">
        <Bar>
          {select}
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <Select
            className="input max-w-[11rem]"
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {ASSET_CATEGORIES.map((s) => (
              <option key={s} value={s}>
                {cap(s)}
              </option>
            ))}
          </Select>
          <Select
            className="input max-w-[12rem]"
            aria-label="Warranty"
            value={warranty}
            onChange={(e) => setWarranty(e.target.value)}
          >
            <option value="">Any warranty</option>
            <option value="expiring">Expiring soon</option>
            <option value="expired">Expired</option>
          </Select>
          <input
            className="input max-w-[14rem]"
            placeholder="Search tag, name, serial…"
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
            title="No assets"
            hint={
              can('asset.add') ? 'Register beds, fans, fridges and other fixed assets.' : undefined
            }
          />
        ) : (
          <Grid
            label="Assets"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    <button className="btn-light btn-sm" onClick={() => setHist(r)}>
                      History
                    </button>
                    {r.status !== 'disposed' && can('asset.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setChange({
                            id: r.id,
                            hostelId: r.hostel_id,
                            name: r.name,
                            from: r.status,
                            status: ASSET_STATUSES.find((s) => s !== r.status && s !== 'disposed'),
                            note: '',
                            roomId: r.room_id || '',
                          })
                        }
                      >
                        Status
                      </button>
                    )}
                    {r.status !== 'disposed' && can('asset.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setForm({
                            ...blank,
                            id: r.id,
                            hostelId: r.hostel_id,
                            name: r.name,
                            category: r.category,
                            assetTag: r.asset_tag,
                            serialNo: r.serial_no || '',
                            roomId: r.room_id || '',
                            assignedStaffId: r.assigned_staff_id || '',
                            vendorId: r.vendor_id || '',
                            purchaseDate: r.purchase_date || '',
                            purchaseCost: r.purchase_cost,
                            warrantyUntil: r.warranty_until || '',
                            notes: r.notes || '',
                          })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {can('asset.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              {
                key: 'asset_tag',
                title: 'Tag',
                render: (r: any) => <span className="font-mono text-xs">{r.asset_tag}</span>,
              },
              {
                key: 'name',
                title: 'Asset',
                minWidth: 180,
                render: (r: any) => (
                  <span>
                    <b>{r.name}</b>
                    <span className="block text-xs text-muted">
                      {[cap(r.category), r.serial_no].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                ),
              },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              {
                key: 'status',
                title: 'Status',
                render: (r: any) => <Badge tone={invTone(r.status)}>{label(r.status)}</Badge>,
              },
              {
                key: 'room_no',
                title: 'Location',
                render: (r: any) =>
                  r.room_no ? `Room ${r.room_no}` : <span className="text-muted">—</span>,
              },
              {
                key: 'assigned_to_name',
                title: 'Assigned to',
                render: (r: any) => r.assigned_to_name || <span className="text-muted">—</span>,
              },
              {
                key: 'purchase_cost',
                title: 'Cost',
                align: 'right',
                render: (r: any) => inr(r.purchase_cost),
              },
              {
                key: 'warranty_until',
                title: 'Warranty',
                render: (r: any) =>
                  r.warranty_until ? (
                    <span title={r.warranty_until}>
                      <Badge tone={warrantyTone[r.warranty_state] || 'muted'}>
                        {r.warranty_state === 'expired' ? 'Expired' : r.warranty_until}
                      </Badge>
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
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
          title={form.id ? 'Edit asset' : 'New asset'}
          onClose={() => setForm(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setForm(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={busy || !form.hostelId || form.name.trim().length < 2}
                onClick={save}
              >
                {busy ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Asset hostel"
                value={form.hostelId}
                disabled={!!form.id}
                onChange={(e) => {
                  set('hostelId', e.target.value);
                  set('roomId', '');
                  set('assignedStaffId', '');
                }}
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={form.id ? 'Tag' : 'Tag (empty = generated)'}>
              <input
                className="input"
                maxLength={30}
                disabled={!!form.id}
                value={form.assetTag}
                onChange={(e) => set('assetTag', e.target.value)}
              />
            </Field>
            <Field label="Name" required>
              <input
                className="input"
                maxLength={120}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </Field>
            <Field label="Category" required>
              <Select
                className="input"
                aria-label="Asset category"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                {ASSET_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Serial no.">
              <input
                className="input"
                maxLength={80}
                value={form.serialNo}
                onChange={(e) => set('serialNo', e.target.value)}
              />
            </Field>
            {!form.id && (
              <Field label="Status">
                <Select
                  className="input"
                  aria-label="Initial status"
                  value={form.status}
                  onChange={(e) => set('status', e.target.value)}
                >
                  {['in_use', 'in_store', 'under_repair'].map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Room">
              <Select
                className="input"
                aria-label="Asset room"
                value={form.roomId}
                onChange={(e) => set('roomId', e.target.value)}
              >
                <option value="">Not in a room</option>
                {refOk(form.hostelId) &&
                  refs.rooms.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_no}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Assigned to">
              <Select
                className="input"
                aria-label="Assigned staff"
                value={form.assignedStaffId}
                onChange={(e) => set('assignedStaffId', e.target.value)}
              >
                <option value="">Nobody</option>
                {refOk(form.hostelId) &&
                  refs.staff.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Vendor">
              <Select
                className="input"
                aria-label="Asset vendor"
                value={form.vendorId}
                onChange={(e) => set('vendorId', e.target.value)}
              >
                <option value="">None</option>
                {refs.vendors.map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Purchase cost (₹)">
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                value={form.purchaseCost}
                onChange={(e) => set('purchaseCost', e.target.value)}
              />
            </Field>
            <Field label="Purchase date">
              <input
                className="input"
                type="date"
                value={form.purchaseDate}
                onChange={(e) => set('purchaseDate', e.target.value)}
              />
            </Field>
            <Field label="Warranty until">
              <input
                className="input"
                type="date"
                value={form.warrantyUntil}
                onChange={(e) => set('warrantyUntil', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Notes">
            <textarea
              className="input min-h-[4rem]"
              maxLength={1000}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
        </Modal>
      )}
      {change && (
        <Modal
          open
          title={`Change status: ${change.name}`}
          onClose={() => setChange(null)}
          footer={
            <>
              <button className="btn-light" onClick={() => setChange(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={
                  busy ||
                  (['under_repair', 'disposed'].includes(change.status) &&
                    change.note.trim().length < 3)
                }
                onClick={() =>
                  run(
                    dispatch(
                      setAssetStatus({
                        id: change.id,
                        body: {
                          status: change.status,
                          ...(change.note.trim() ? { note: change.note.trim() } : {}),
                          ...(change.status === 'in_use' ? { roomId: change.roomId || null } : {}),
                        },
                      }),
                    ).unwrap(),
                    'Status changed',
                    () => setChange(null),
                  )
                }
              >
                {busy ? <Spinner /> : 'Change'}
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-muted">
            Now <b>{label(change.from)}</b>. A disposed asset cannot be changed again.
          </p>
          <Field label="New status" required>
            <Select
              className="input"
              aria-label="New status"
              value={change.status}
              onChange={(e) => setChange({ ...change, status: e.target.value })}
            >
              {ASSET_STATUSES.filter((s) => s !== change.from).map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </Select>
          </Field>
          {change.status === 'in_use' && (
            <Field label="Room">
              <Select
                className="input"
                aria-label="Place in room"
                value={change.roomId}
                onChange={(e) => setChange({ ...change, roomId: e.target.value })}
              >
                <option value="">Not in a room</option>
                {refOk(change.hostelId) &&
                  refs.rooms.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_no}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
          <Field label="Note" required={['under_repair', 'disposed'].includes(change.status)}>
            <input
              className="input"
              maxLength={300}
              value={change.note}
              onChange={(e) => setChange({ ...change, note: e.target.value })}
            />
          </Field>
        </Modal>
      )}
      {hist && (
        <Modal
          open
          title={`History: ${hist.name}`}
          onClose={() => setHist(null)}
          footer={
            <button className="btn-light" onClick={() => setHist(null)}>
              Close
            </button>
          }
        >
          {history.status === 'loading' ? (
            <Skeleton />
          ) : (
            <ol className="space-y-2 text-sm">
              {history.data.map((h: any) => (
                <li key={h.id} className="rounded border border-line px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <b>
                      {h.event === 'status'
                        ? `${label(h.from_status || '')} → ${label(h.to_status || '')}`
                        : cap(h.event)}
                    </b>
                    <span className="text-xs text-muted">{when(h.created_at)}</span>
                  </div>
                  {h.note && <div className="text-muted">{h.note}</div>}
                </li>
              ))}
            </ol>
          )}
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.asset_tag ?? '') } : null}
        entity={'asset'}
        singular={'asset'}
        onDelete={(id) => dispatch(deleteAsset(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Asset deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
