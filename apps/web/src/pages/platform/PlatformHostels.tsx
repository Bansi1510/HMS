import { useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchPlatformHostels } from '../../slices/platformHostel/thunk';
import { selectPlatformHostels } from '../../slices/platformHostel/reducer';
import { asQuery } from '../../service/platformQuery';
import { EnterOrganization } from './EnterOrganization';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';

const date = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
export default function PlatformHostels() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const dispatch = useAppDispatch();
  const load = () =>
    void dispatch(fetchPlatformHostels({ page, limit: pageSize, q: search, type, status }));
  useEffect(load, [dispatch, pageSize, page, search, type, status]);
  const q = asQuery(useAppSelector(selectPlatformHostels), load, true);
  const s = q.data?.summary;
  return (
    <>
      <PageHeader title="All hostels" />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {[
          ['Hostels', s?.hostels],
          ['Organizations', s?.organizations],
          ['Total beds', s?.beds],
        ].map(([l, v]) => (
          <div key={l as string} className="card p-4">
            <p className="text-xs uppercase text-muted">{l}</p>
            <p className="text-2xl font-semibold text-heading">{v ?? '—'}</p>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search hostel, code or organization…"
            aria-label="Search hostels"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            className="input w-36"
            aria-label="Type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All types</option>
            <option>boys</option>
            <option>girls</option>
            <option>coed</option>
          </Select>
          <Select
            className="input w-36"
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option>active</option>
            <option>inactive</option>
          </Select>
        </div>
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data.rows.length ? (
          <Empty title="No hostels found" />
        ) : (
          <>
            <Grid
              label="All hostels"
              rows={q.data.rows}
              columns={[
                {
                  key: 'name',
                  title: 'Hostel',
                  minWidth: 160,
                  render: (h: any) => (
                    <>
                      <b className="text-heading">{h.name}</b>
                      <div className="text-xs text-muted">{h.code}</div>
                    </>
                  ),
                },
                {
                  key: 'organization_name',
                  title: 'Organization',
                  minWidth: 160,
                  render: (h: any) => (
                    <>
                      {h.organization_name}{' '}
                      {h.organization_status !== 'active' && (
                        <Badge tone="warning">{h.organization_status}</Badge>
                      )}
                    </>
                  ),
                },
                { key: 'branch_name', title: 'Branch', render: (h: any) => h.branch_name || '—' },
                {
                  key: 'type',
                  title: 'Type',
                  render: (h: any) => <span className="capitalize">{h.type}</span>,
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (h: any) => (
                    <Badge tone={h.status === 'active' ? 'success' : 'muted'}>{h.status}</Badge>
                  ),
                },
                {
                  key: 'total_beds',
                  title: 'Beds',
                  align: 'right',
                  dataType: 'number',
                  render: (h: any) => (
                    <>
                      {h.total_beds}
                      <div className="text-xs text-muted">{h.available} free</div>
                    </>
                  ),
                },
                {
                  key: 'occupied',
                  title: 'Occupancy',
                  minWidth: 140,
                  render: (h: any) => {
                    const usable = h.total_beds - h.maintenance;
                    const p = usable ? Math.round(((h.occupied + h.reserved) / usable) * 100) : 0;
                    return (
                      <>
                        <div className="h-2 overflow-hidden rounded-full bg-page">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${p}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted">{p}%</span>
                      </>
                    );
                  },
                },
                { key: 'created_at', title: 'Created', render: (h: any) => date(h.created_at) },
                {
                  key: '_actions',
                  title: '',
                  sortable: false,
                  fixed: 'right',
                  width: 90,
                  align: 'right',
                  render: (h: any) =>
                    h.organization_status === 'active' ? (
                      <EnterOrganization id={h.organization_id} name={h.organization_name} />
                    ) : null,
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
      <p className="mt-3 text-xs text-muted">
        Read-only overview. Bed counts only — no student or financial data is shown here.
      </p>
    </>
  );
}
