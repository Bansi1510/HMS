import { useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  changePlatformOrganization,
  fetchPlatformOrganization,
  fetchPlatformOrganizations,
} from '../../slices/platformOrganization/thunk';
import {
  resetPlatformOrganizationDetail,
  selectPlatformOrganization,
  selectPlatformOrganizations,
} from '../../slices/platformOrganization/reducer';
import { asQuery } from '../../service/platformQuery';
import { usePlatform } from './PlatformApp';
import { EnterOrganization } from './EnterOrganization';
import { OrganizationForm } from './OrganizationForm';
import { BillingPanel } from './PlatformBilling';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  errMsg,
} from '../../components/ui/Common';

const tone = (s: string) =>
  (s === 'active' ? 'success' : s === 'suspended' ? 'danger' : 'warning') as
    'success' | 'danger' | 'warning';
export default function PlatformOrganizations() {
  const [view, setView] = useState<'orgs' | 'billing'>('orgs');
  const [billOrg, setBillOrg] = useState<any>(null);
  const { admin } = usePlatform();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const loadList = () =>
    void dispatch(fetchPlatformOrganizations({ page, limit: pageSize, q: search, status }));
  useEffect(loadList, [dispatch, pageSize, page, search, status]);
  const q = asQuery(useAppSelector(selectPlatformOrganizations), loadList, true);
  const [sel, setSel] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string } | null>(null);
  const [act, setAct] = useState<{ id: string; to: 'suspend' | 'activate' } | null>(null);
  const [reason, setReason] = useState('');
  const loadDetail = () => {
    if (sel) void dispatch(fetchPlatformOrganization(sel));
  };
  useEffect(() => {
    if (sel) void dispatch(fetchPlatformOrganization(sel));
    else dispatch(resetPlatformOrganizationDetail());
  }, [dispatch, sel]);
  const detail = asQuery(useAppSelector(selectPlatformOrganization), loadDetail, true);
  const [pending, setPending] = useState(false);
  const change = {
    isPending: pending,
    mutate: () => {
      if (!act) return;
      setPending(true);
      dispatch(changePlatformOrganization({ id: act.id, to: act.to, reason }))
        .unwrap()
        .then(() => {
          toast('success', `Organization ${act.to === 'suspend' ? 'suspended' : 'activated'}`);
          setAct(null);
          setReason('');
          loadList();
          loadDetail();
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setPending(false));
    },
  };
  return (
    <>
      <PageHeader
        title="Organizations"
        actions={
          admin.role === 'super_admin' && (
            <button className="btn-primary" onClick={() => setForm({})}>
              + Add new organization
            </button>
          )
        }
      />
      <div className="mb-3 flex gap-2">
        <button
          className={view === 'orgs' ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
          onClick={() => setView('orgs')}
        >
          Organizations
        </button>
        <button
          className={view === 'billing' ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
          onClick={() => setView('billing')}
        >
          Plans &amp; billing
        </button>
      </div>
      {view === 'billing' && <BillingPanel />}
      <Modal
        open={!!billOrg}
        wide
        onClose={() => setBillOrg(null)}
        title={`Billing — ${billOrg?.name ?? ''}`}
      >
        {billOrg && <BillingPanel orgId={billOrg.id} />}
      </Modal>
      {view === 'orgs' && (
        <>
          <OrganizationForm
            open={!!form}
            editId={form?.id}
            onClose={() => setForm(null)}
            onSaved={loadList}
          />
          <div className="card">
            <div className="flex flex-wrap gap-2 border-b border-line p-3">
              <input
                className="input max-w-xs"
                placeholder="Search name or slug…"
                aria-label="Search organizations"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <Select
                className="input w-40"
                aria-label="Filter by status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option>active</option>
                <option>suspended</option>
                <option>pending</option>
              </Select>
            </div>
            {q.isLoading ? (
              <Skeleton />
            ) : q.isError ? (
              <ErrorState error={q.error} retry={() => void q.refetch()} />
            ) : !q.data.rows.length ? (
              <Empty title="No organizations found" />
            ) : (
              <>
                <Grid
                  label="Organizations"
                  rows={q.data.rows}
                  columns={[
                    {
                      key: 'name',
                      title: 'Organization',
                      minWidth: 170,
                      render: (o: any) => (
                        <span className="font-medium text-heading">{o.name}</span>
                      ),
                    },
                    { key: 'city', title: 'City' },
                    { key: 'members', title: 'Members', dataType: 'number', align: 'right' },
                    { key: 'branches', title: 'Branches', dataType: 'number', align: 'right' },
                    {
                      key: 'status',
                      title: 'Status',
                      render: (o: any) => <Badge tone={tone(o.status)}>{o.status}</Badge>,
                    },
                    {
                      key: 'created_at',
                      title: 'Registered',
                      render: (o: any) => new Date(o.created_at).toLocaleDateString(),
                    },
                    {
                      key: '_actions',
                      title: '',
                      sortable: false,
                      fixed: 'right',
                      width: 190,
                      align: 'right',
                      render: (o: any) => (
                        <div className="flex justify-end gap-1">
                          <button className="btn-light btn-sm" onClick={() => setSel(o.id)}>
                            View
                          </button>
                          <button
                            className="btn-light btn-sm btn-icon"
                            title="Billing"
                            aria-label={`Billing of ${o.name}`}
                            onClick={() => setBillOrg(o)}
                          >
                            <Icon name="wallet" size={15} />
                          </button>
                          {admin.role === 'super_admin' && o.status !== 'closed' && (
                            <button
                              className="btn-light btn-sm"
                              onClick={() => setForm({ id: o.id })}
                            >
                              Edit
                            </button>
                          )}
                          {o.status === 'active' && <EnterOrganization id={o.id} name={o.name} />}
                        </div>
                      ),
                    },
                  ]}
                  paging={{
                    onLimit: setPageSize,
                    page: q.data.meta.page,
                    limit: q.data.meta.limit,
                    total: q.data.meta.total,
                    onPage: setPage,
                  }}
                />
              </>
            )}
          </div>
          <Modal
            open={!!sel}
            onClose={() => setSel(null)}
            title="Organization details"
            footer={
              <>
                {admin.role === 'super_admin' &&
                  detail.data &&
                  (detail.data.status === 'active' ? (
                    <button
                      className="btn-danger"
                      onClick={() => setAct({ id: detail.data.id, to: 'suspend' })}
                    >
                      Suspend
                    </button>
                  ) : (
                    detail.data.status !== 'closed' && (
                      <button
                        className="btn-primary"
                        onClick={() => setAct({ id: detail.data.id, to: 'activate' })}
                      >
                        Activate
                      </button>
                    )
                  ))}
                <button className="btn-light" onClick={() => setSel(null)}>
                  Close
                </button>
              </>
            }
          >
            {detail.isError ? (
              <ErrorState error={detail.error} />
            ) : !detail.data ? (
              <Skeleton rows={4} />
            ) : (
              <dl className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs text-muted">Name</dt>
                  <dd className="font-medium">{detail.data.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Status</dt>
                  <dd>
                    <Badge tone={tone(detail.data.status)}>{detail.data.status}</Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Owner</dt>
                  <dd>
                    {detail.data.owner_name || '—'} · {detail.data.ownerMobile}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Location</dt>
                  <dd>{[detail.data.city, detail.data.state].filter(Boolean).join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Members</dt>
                  <dd>{detail.data.counts.members}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Branches</dt>
                  <dd>{detail.data.counts.branches}</dd>
                </div>
                <p className="col-span-2 text-xs text-muted">
                  Summary only. Viewing this organization was recorded in the platform audit log.
                </p>
              </dl>
            )}
          </Modal>
          <Modal
            open={!!act}
            onClose={() => setAct(null)}
            title={act?.to === 'suspend' ? 'Suspend organization' : 'Activate organization'}
            footer={
              <>
                <button className="btn-light" onClick={() => setAct(null)}>
                  Cancel
                </button>
                <button
                  className={act?.to === 'suspend' ? 'btn-danger' : 'btn-primary'}
                  disabled={reason.trim().length < 5 || change.isPending}
                  onClick={() => change.mutate()}
                >
                  Confirm
                </button>
              </>
            }
          >
            <Field label="Reason (recorded in the audit log)" required>
              <textarea
                className="input"
                rows={3}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            {act?.to === 'suspend' && (
              <p className="text-xs text-muted">
                All users of this organization lose access immediately.
              </p>
            )}
          </Modal>
        </>
      )}
    </>
  );
}
