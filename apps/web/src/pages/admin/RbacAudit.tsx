import { useEffect } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchRbacAudit } from '../../slices/rbacAudit/thunk';
import { selectRbacAudit } from '../../slices/rbacAudit/reducer';
import { firstLoad } from '../../slices/auth/ui';
import { failureError } from '../../service/failure';
import { Badge, Empty, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
export default function RbacAudit({ embedded = false }: { embedded?: boolean }) {
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectRbacAudit);
  useEffect(() => {
    void dispatch(fetchRbacAudit());
  }, [dispatch]);
  return (
    <>
      {!embedded && <PageHeader title="Access Audit Log" trail={['Administration']} />}
      <div className="card">
        {firstLoad(q, q.data.length > 0) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={failureError(q.error)} retry={() => void dispatch(fetchRbacAudit())} />
        ) : !q.data.length ? (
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
