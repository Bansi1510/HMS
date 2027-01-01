import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAuditFacets, fetchAuditLogs } from '../../slices/auditLog/thunk';
import { selectAuditFacets, selectAuditLogs } from '../../slices/auditLog/reducer';
import { firstLoad } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import RbacAudit from './RbacAudit';

const TONE: Record<string, any> = {
  create: 'success',
  add: 'success',
  update: 'info',
  edit: 'info',
  delete: 'danger',
  remove: 'danger',
  approve: 'success',
  reject: 'danger',
  cancel: 'warning',
};
const tone = (a: string) => TONE[(a.split('.').pop() || '').split('_')[0]] || 'muted';
const short = (d: any) => {
  if (!d) return '';
  const { impersonatedBy: _i, ...rest } = d;
  const s = JSON.stringify(rest);
  return s === '{}' ? '' : s;
};

function Activity() {
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectAuditLogs);
  const facets = useAppSelector(selectAuditFacets);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const load = useCallback(
    () => void dispatch(fetchAuditLogs({ page, limit: pageSize, entity, action, from, to })),
    [dispatch, page, pageSize, entity, action, from, to],
  );
  useEffect(load, [load]);
  useEffect(() => {
    void dispatch(fetchAuditFacets());
  }, [dispatch]);
  const reset = (fn: (v: string) => void) => (v: string) => {
    fn(v);
    setPage(1);
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted">
          Module
          <Select
            aria-label="Module"
            className="mt-1 w-44"
            value={entity}
            onChange={(e) => reset(setEntity)(e.target.value)}
          >
            <option value="">All modules</option>
            {facets.entities.map((x) => (
              <option key={x} value={x}>
                {x.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-muted">
          Action
          <Select
            aria-label="Action"
            className="mt-1 w-44"
            value={action}
            onChange={(e) => reset(setAction)(e.target.value)}
          >
            <option value="">All actions</option>
            {facets.actions.map((x) => (
              <option key={x} value={x}>
                {x.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-muted">
          From
          <input
            type="date"
            className="input mt-1"
            aria-label="From date"
            value={from}
            onChange={(e) => reset(setFrom)(e.target.value)}
          />
        </label>
        <label className="text-xs text-muted">
          To
          <input
            type="date"
            className="input mt-1"
            aria-label="To date"
            value={to}
            onChange={(e) => reset(setTo)(e.target.value)}
          />
        </label>
      </div>
      <div className="card">
        {firstLoad(q, q.data.rows.length > 0) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={load} />
        ) : !q.data.rows.length ? (
          <Empty title="No activity recorded yet" />
        ) : (
          <Grid
            label="Activity log"
            rows={q.data.rows}
            columns={[
              {
                key: 'created_at',
                title: 'When',
                width: 180,
                render: (l: any) => new Date(l.created_at).toLocaleString('en-IN'),
              },
              {
                key: 'actor',
                title: 'Who',
                minWidth: 150,
                render: (l: any) => (
                  <>
                    {l.actor || '—'}{' '}
                    {l.support_session && <Badge tone="warning">System Admin</Badge>}
                  </>
                ),
              },
              {
                key: 'action',
                title: 'Action',
                render: (l: any) => (
                  <Badge tone={tone(l.action)}>{l.action.replace(/_/g, ' ')}</Badge>
                ),
              },
              {
                key: 'entity',
                title: 'Module',
                render: (l: any) => (
                  <span className="capitalize">{(l.entity || '').replace(/_/g, ' ')}</span>
                ),
              },
              {
                key: 'diff',
                title: 'Details',
                minWidth: 260,
                sortable: false,
                render: (l: any) => (
                  <span className="text-xs text-muted" title={short(l.diff)}>
                    {short(l.diff)}
                  </span>
                ),
              },
              { key: 'ip', title: 'IP', render: (l: any) => l.ip || '—' },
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
    </>
  );
}

/** This hostel account's own history only (other hostels never appear here). */
export default function AuditLogs() {
  const [tab, setTab] = useState<'activity' | 'access'>('activity');
  return (
    <>
      <PageHeader title="Audit Logs" trail={['Administration']} />
      <div className="mb-3 flex gap-2">
        {(
          [
            ['activity', 'Activity'],
            ['access', 'Access changes'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            className={tab === k ? 'btn-primary btn-sm' : 'btn-light btn-sm'}
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === 'activity' ? <Activity /> : <RbacAudit embedded />}
    </>
  );
}
