import { useQuery } from '@tanstack/react-query';
import { Grid } from '../../components/ui/Grid';
import { api } from '../../lib/api';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
export default function RbacAudit() {
  const q = useQuery({ queryKey: ['rbac-audit'], queryFn: () => api<any[]>('/rbac/audit') });
  return (
    <>
      <PageHeader title="Access Audit Log" trail={['Administration']} />
      <div className="card">
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : !q.data?.length ? (
          <Empty />
        ) : (
          <Grid
            label="Access audit log"
            rows={q.data}
            columns={[
              {
                key: 'created_at',
                title: 'When',
                width: 180,
                render: (l: any) => new Date(l.created_at).toLocaleString(),
              },
              { key: 'action', title: 'Action', render: (l: any) => <Badge>{l.action}</Badge> },
              { key: 'entity', title: 'Entity' },
              {
                key: 'after',
                title: 'Details',
                minWidth: 240,
                sortable: false,
                render: (l: any) => (
                  <span className="text-xs text-muted" title={JSON.stringify(l.after)}>
                    {l.after ? JSON.stringify(l.after) : ''}
                  </span>
                ),
              },
            ]}
          />
        )}
      </div>
    </>
  );
}
