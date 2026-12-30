import { useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { qs } from '../../lib/api';
import { usePlatform } from './PlatformApp';
import { EnterOrganization } from './EnterOrganization';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
  Skeleton,
  errMsg,
} from '../../components/ui/Common';

const tone = (s: string) =>
  (s === 'active' ? 'success' : s === 'suspended' ? 'danger' : 'warning') as
    'success' | 'danger' | 'warning';
export default function PlatformOrganizations() {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const q = useQuery({
    queryKey: ['p-orgs', page, search, status],
    queryFn: () => papi<any>(`/organizations${qs({ page, limit: 10, q: search, status })}`),
    placeholderData: (p) => p,
  });
  const [sel, setSel] = useState<string | null>(null);
  const [act, setAct] = useState<{ id: string; to: 'suspend' | 'activate' } | null>(null);
  const [reason, setReason] = useState('');
  const detail = useQuery({
    queryKey: ['p-org', sel],
    queryFn: () => papi<any>(`/organizations/${sel}`),
    enabled: !!sel,
  });
  const change = useMutation({
    mutationFn: () => papi(`/organizations/${act!.id}/${act!.to}`, { body: { reason } }),
    onSuccess: () => {
      toast('success', `Organization ${act!.to === 'suspend' ? 'suspended' : 'activated'}`);
      setAct(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['p-orgs'] });
      void qc.invalidateQueries({ queryKey: ['p-org'] });
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  return (
    <>
      <PageHeader title="Organizations" />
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
          <select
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
          </select>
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
                  render: (o: any) => <span className="font-medium text-heading">{o.name}</span>,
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
                  width: 150,
                  align: 'right',
                  render: (o: any) => (
                    <div className="flex justify-end gap-1">
                      <button className="btn-light btn-sm" onClick={() => setSel(o.id)}>
                        View
                      </button>
                      {o.status === 'active' && <EnterOrganization id={o.id} name={o.name} />}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination
              page={q.data.meta.page}
              limit={q.data.meta.limit}
              total={q.data.meta.total}
              onPage={setPage}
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
        {detail.isLoading ? (
          <Skeleton rows={4} />
        ) : detail.isError ? (
          <ErrorState error={detail.error} />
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
  );
}
