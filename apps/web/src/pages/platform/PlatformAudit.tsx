import { useEffect } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchPlatformAudit } from '../../slices/platformAudit/thunk';
import { selectPlatformAudit } from '../../slices/platformAudit/reducer';
import { asQuery } from '../../service/platformQuery';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
export default function PlatformAudit() {
  const dispatch = useAppDispatch();
  const load = () => void dispatch(fetchPlatformAudit());
  useEffect(load, [dispatch]);
  const q = asQuery(useAppSelector(selectPlatformAudit), load);
  return (
    <>
      <PageHeader title="Platform Audit Log" />
      <div className="card">
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.length ? (
          <Empty />
        ) : (
          <Grid
            label="Platform audit log"
            rows={q.data}
            columns={[
              {
                key: 'created_at',
                title: 'When',
                width: 180,
                render: (l: any) => new Date(l.created_at).toLocaleString(),
              },
              { key: 'admin_name', title: 'Admin' },
              { key: 'action', title: 'Action', render: (l: any) => <Badge>{l.action}</Badge> },
              {
                key: 'detail',
                title: 'Detail',
                minWidth: 240,
                sortable: false,
                render: (l: any) => (
                  <span className="text-xs text-muted" title={JSON.stringify(l.detail)}>
                    {l.detail ? JSON.stringify(l.detail) : ''}
                  </span>
                ),
              },
              { key: 'ip', title: 'IP' },
            ]}
          />
        )}
      </div>
    </>
  );
}
