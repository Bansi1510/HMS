import { useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  decidePlatformManualPayment,
  extendPlatformSubscription,
  fetchPlatformInvoices,
  fetchPlatformManualPayments,
  fetchPlatformPayments,
  fetchPlatformPlans,
  fetchPlatformProofUrl,
  fetchPlatformSubscriptions,
  fetchPlatformWebhookEvents,
  runPlatformBillingOp,
  updatePlatformPlan,
} from '../../slices/platformBilling/thunk';
import { selectPlatformBilling } from '../../slices/platformBilling/reducer';
import { fetchPlatformDashboard } from '../../slices/platformDashboard/thunk';
import { asQuery } from '../../service/platformQuery';
import { usePlatform } from './PlatformApp';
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

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
const date = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const tone = (s: string) =>
  (
    ({
      active: 'success',
      trialing: 'info',
      past_due: 'warning',
      expired: 'danger',
      cancelled: 'danger',
      paid: 'success',
      issued: 'warning',
      void: 'muted',
      succeeded: 'success',
      pending: 'warning',
      approved: 'success',
      rejected: 'danger',
      mismatch: 'danger',
      failed: 'danger',
      processed: 'success',
      received: 'muted',
      ignored: 'muted',
    }) as Record<string, any>
  )[s] || 'muted';
const mine = (rows: any[], orgId?: string) =>
  orgId ? rows.filter((r) => r.organization_id === orgId) : rows;
const TABS = [
  'Manual payments',
  'Subscriptions',
  'Plans',
  'Payments',
  'Invoices',
  'Operations',
] as const;

export default function PlatformBilling() {
  return (
    <>
      <PageHeader title="Billing" />
      <BillingPanel />
    </>
  );
}

/** Billing tabs. With `orgId` every list shows that organization only (no global Plans / webhook tabs). */
export function BillingPanel({ orgId }: { orgId?: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Manual payments');
  const { admin } = usePlatform();
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {TABS.filter((t) =>
          orgId
            ? t !== 'Plans' && t !== 'Operations'
            : t !== 'Operations' || admin.role === 'super_admin',
        ).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`-mb-px border-b-2 px-4 py-2 font-medium ${tab === t ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Manual payments' && <Manual orgId={orgId} />}
      {tab === 'Subscriptions' && <Subs orgId={orgId} />}
      {tab === 'Plans' && <Plans />}
      {tab === 'Payments' && (
        <Table
          orgId={orgId}
          path="/payments"
          cols={[
            ['organization_name', 'Organization'],
            ['invoice_number', 'Invoice'],
            ['method', 'Method'],
            ['amount', 'Amount', inr],
            ['status', 'Status', (v) => <Badge tone={tone(v)}>{v}</Badge>],
            ['created_at', 'Created', date],
          ]}
        />
      )}
      {tab === 'Invoices' && (
        <Table
          orgId={orgId}
          path="/invoices"
          cols={[
            ['invoice_number', 'Invoice'],
            ['organization_name', 'Organization'],
            ['kind', 'Type'],
            ['total', 'Total', inr],
            ['status', 'Status', (v) => <Badge tone={tone(v)}>{v}</Badge>],
            ['issued_at', 'Issued', date],
          ]}
        />
      )}
      {tab === 'Operations' && <Ops />}
    </>
  );
}

function Table({
  path,
  cols,
  orgId,
}: {
  path: string;
  cols: [string, string, ((v: any) => any)?][];
  orgId?: string;
}) {
  const dispatch = useAppDispatch();
  const thunk = path === '/payments' ? fetchPlatformPayments : fetchPlatformInvoices;
  const load = () => void dispatch(thunk());
  useEffect(load, [dispatch, path]);
  const b = useAppSelector(selectPlatformBilling);
  const q = asQuery(path === '/payments' ? b.payments : b.invoices, load);
  if (q.isLoading) return <Skeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  return (
    <div className="card overflow-x-auto">
      {!q.data?.length ? (
        <Empty />
      ) : (
        <Grid
          label="Billing records"
          rows={mine(q.data, orgId).map((r: any, i: number) => ({ __i: i, ...r }))}
          keyField="__i"
          columns={cols.map(([k, h, fm]: any) => ({
            key: k,
            title: h,
            render: (r: any) => (fm ? fm(r[k]) : r[k]),
          }))}
        />
      )}
    </div>
  );
}

function Manual({ orgId }: { orgId?: string }) {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [status, setStatus] = useState('pending');
  const [sel, setSel] = useState<any>(null);
  const [note, setNote] = useState('');
  const load = () => void dispatch(fetchPlatformManualPayments(status));
  useEffect(load, [dispatch, status]);
  const q = asQuery(useAppSelector(selectPlatformBilling).manual, load);
  const [pending, setPending] = useState(false);
  const act = {
    isPending: pending,
    mutate: (d: 'approve' | 'reject') => {
      setPending(true);
      dispatch(decidePlatformManualPayment({ id: sel.id, decision: d, note: note || undefined }))
        .unwrap()
        .then(() => {
          toast('success', d === 'approve' ? 'Approved — plan activated' : 'Rejected');
          setSel(null);
          setNote('');
          load();
          void dispatch(fetchPlatformDashboard());
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setPending(false));
    },
  };
  const proof = async () => {
    try {
      const r = await dispatch(fetchPlatformProofUrl(sel.id)).unwrap();
      window.open(r.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast('error', errMsg(e));
    }
  };
  return (
    <>
      <div className="mb-3 flex gap-2">
        {['pending', 'approved', 'rejected'].map((s) => (
          <button
            key={s}
            className={`btn-sm capitalize ${status === s ? 'btn-primary' : 'btn-light'}`}
            onClick={() => setStatus(s)}
          >
            {s}
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <Skeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : (
        <div className="card overflow-x-auto">
          {!q.data?.length ? (
            <Empty title={`No ${status} payments`} />
          ) : (
            <Grid
              label="Manual payments"
              rows={mine(q.data, orgId)}
              columns={[
                {
                  key: 'organization_name',
                  title: 'Organization',
                  minWidth: 160,
                  render: (r: any) => (
                    <span className="font-medium text-heading">{r.organization_name}</span>
                  ),
                },
                { key: 'invoice_number', title: 'Invoice' },
                { key: 'plan_name', title: 'Plan' },
                {
                  key: 'reference',
                  title: 'Reference',
                  render: (r: any) => <span className="font-mono text-xs">{r.reference}</span>,
                },
                {
                  key: 'amount',
                  title: 'Amount',
                  align: 'right',
                  dataType: 'number',
                  render: (r: any) => inr(r.amount),
                },
                { key: 'created_at', title: 'Submitted', render: (r: any) => date(r.created_at) },
                {
                  key: '_actions',
                  title: '',
                  sortable: false,
                  fixed: 'right',
                  width: 100,
                  align: 'right',
                  render: (r: any) => (
                    <button className="btn-light btn-sm" onClick={() => setSel(r)}>
                      Review
                    </button>
                  ),
                },
              ]}
            />
          )}
        </div>
      )}
      <Modal
        open={!!sel}
        onClose={() => setSel(null)}
        title="Review manual payment"
        footer={
          sel?.status === 'pending' && admin.role === 'super_admin' ? (
            <>
              <button
                className="btn-light text-danger"
                disabled={act.isPending || note.trim().length < 5}
                onClick={() => act.mutate('reject')}
              >
                Reject
              </button>
              <button
                className="btn-primary"
                disabled={act.isPending}
                onClick={() => act.mutate('approve')}
              >
                {act.isPending ? <Spinner /> : 'Approve & activate'}
              </button>
            </>
          ) : undefined
        }
      >
        {sel && (
          <>
            <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-muted">Organization</dt>
              <dd>{sel.organization_name}</dd>
              <dt className="text-muted">Invoice total</dt>
              <dd>{inr(sel.invoice_total)}</dd>
              <dt className="text-muted">Paid amount</dt>
              <dd>{inr(sel.amount)}</dd>
              <dt className="text-muted">Reference</dt>
              <dd className="font-mono">{sel.reference}</dd>
              <dt className="text-muted">Paid on</dt>
              <dd>{date(sel.paid_on)}</dd>
              {sel.note && (
                <>
                  <dt className="text-muted">Note</dt>
                  <dd>{sel.note}</dd>
                </>
              )}
              {sel.review_note && (
                <>
                  <dt className="text-muted">Review note</dt>
                  <dd>{sel.review_note}</dd>
                </>
              )}
            </dl>
            {sel.proof_file_id && (
              <button className="btn-light btn-sm mb-3" onClick={() => void proof()}>
                View proof (opens a 5-minute link)
              </button>
            )}
            {sel.status === 'pending' &&
              (admin.role === 'super_admin' ? (
                <Field label="Note (required to reject)">
                  <input
                    className="input"
                    value={note}
                    maxLength={300}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
              ) : (
                <p className="text-sm text-muted">Support admins can view but not decide.</p>
              ))}
          </>
        )}
      </Modal>
    </>
  );
}

function Subs({ orgId }: { orgId?: string }) {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [status, setStatus] = useState('');
  const [ext, setExt] = useState<any>(null);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState('');
  const load = () => void dispatch(fetchPlatformSubscriptions(status));
  useEffect(load, [dispatch, status]);
  const q = asQuery(useAppSelector(selectPlatformBilling).subs, load);
  const [pending, setPending] = useState(false);
  const go = {
    isPending: pending,
    mutate: () => {
      setPending(true);
      dispatch(extendPlatformSubscription({ orgId: ext.organization_id, days, reason }))
        .unwrap()
        .then(() => {
          toast('success', 'Subscription extended');
          setExt(null);
          setReason('');
          load();
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setPending(false));
    },
  };
  return (
    <>
      <Select
        className="input mb-3 max-w-[200px]"
        aria-label="Filter by status"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All statuses</option>
        {['trialing', 'active', 'past_due', 'expired', 'cancelled'].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </Select>
      {q.isLoading ? (
        <Skeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : (
        <div className="card overflow-x-auto">
          {!q.data?.length ? (
            <Empty />
          ) : (
            <Grid
              label="Subscriptions"
              rows={mine(q.data, orgId)}
              columns={[
                {
                  key: 'organization_name',
                  title: 'Organization',
                  minWidth: 160,
                  render: (s: any) => (
                    <span className="font-medium text-heading">{s.organization_name}</span>
                  ),
                },
                { key: 'plan_name', title: 'Plan' },
                {
                  key: 'status',
                  title: 'Status',
                  render: (s: any) => (
                    <Badge tone={tone(s.status)}>{s.status.replace('_', ' ')}</Badge>
                  ),
                },
                {
                  key: 'billing_cycle',
                  title: 'Cycle',
                  render: (s: any) => <span className="capitalize">{s.billing_cycle}</span>,
                },
                {
                  key: 'current_period_end',
                  title: 'Period ends',
                  render: (s: any) =>
                    date(s.status === 'trialing' ? s.trial_ends_at : s.current_period_end),
                },
                {
                  key: '_actions',
                  title: '',
                  sortable: false,
                  fixed: 'right',
                  width: 100,
                  align: 'right',
                  render: (s: any) =>
                    admin.role === 'super_admin' ? (
                      <button className="btn-light btn-sm" onClick={() => setExt(s)}>
                        Extend
                      </button>
                    ) : null,
                },
              ]}
            />
          )}
        </div>
      )}
      <Modal
        open={!!ext}
        onClose={() => setExt(null)}
        title={`Extend — ${ext?.organization_name ?? ''}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setExt(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={go.isPending || reason.trim().length < 5}
              onClick={() => go.mutate()}
            >
              Extend
            </button>
          </>
        }
      >
        <Field label="Days" required>
          <input
            className="input"
            type="number"
            min={1}
            max={365}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </Field>
        <Field label="Reason (audited)" required>
          <input
            className="input"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </Modal>
    </>
  );
}

function Plans() {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const load = () => void dispatch(fetchPlatformPlans());
  useEffect(load, [dispatch]);
  const q = asQuery(useAppSelector(selectPlatformBilling).plans, load);
  const [edit, setEdit] = useState<any>(null);
  const [pending, setPending] = useState(false);
  const save = {
    isPending: pending,
    mutate: () => {
      setPending(true);
      dispatch(
        updatePlatformPlan({
          id: edit.id,
          body: {
            name: edit.name,
            priceMonthly: edit.price_monthly,
            priceYearly: edit.price_yearly,
            taxPercent: Number(edit.tax_percent),
            trialDays: Number(edit.trial_days),
            isPublic: edit.is_public,
            isActive: edit.is_active,
          },
        }),
      )
        .unwrap()
        .then(() => {
          toast('success', 'Plan updated');
          setEdit(null);
          load();
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setPending(false));
    },
  };
  if (q.isLoading) return <Skeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const f = (k: string) => ({
    value: edit[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEdit({ ...edit, [k]: e.target.value }),
  });
  return (
    <>
      <div className="card overflow-x-auto">
        <Grid
          label="Plans"
          rows={q.data!}
          columns={[
            {
              key: 'name',
              title: 'Plan',
              minWidth: 140,
              render: (p: any) => (
                <>
                  {p.name}
                  <div className="text-xs text-muted">{p.code}</div>
                </>
              ),
            },
            {
              key: 'price_monthly',
              title: 'Monthly',
              align: 'right',
              dataType: 'number',
              render: (p: any) => inr(p.price_monthly),
            },
            {
              key: 'price_yearly',
              title: 'Yearly',
              align: 'right',
              dataType: 'number',
              render: (p: any) => inr(p.price_yearly),
            },
            { key: 'tax_percent', title: 'GST', render: (p: any) => `${Number(p.tax_percent)}%` },
            { key: 'trial_days', title: 'Trial', render: (p: any) => `${p.trial_days}d` },
            {
              key: 'features',
              title: 'Limits',
              sortable: false,
              minWidth: 200,
              render: (p: any) => (
                <span className="text-xs">
                  {p.features
                    .filter((x: any) => x.kind === 'limit')
                    .map((x: any) => `${x.key.replace('max_', '')}: ${x.value ?? '∞'}`)
                    .join(' · ')}
                </span>
              ),
            },
            {
              key: 'is_active',
              title: 'Status',
              render: (p: any) => (
                <Badge tone={p.is_active ? 'success' : 'muted'}>
                  {p.is_active ? 'active' : 'inactive'}
                </Badge>
              ),
            },
            {
              key: '_actions',
              title: '',
              sortable: false,
              fixed: 'right',
              width: 90,
              align: 'right',
              render: (p: any) =>
                admin.role === 'super_admin' ? (
                  <button className="btn-light btn-sm" onClick={() => setEdit({ ...p })}>
                    Edit
                  </button>
                ) : null,
            },
          ]}
        />
      </div>
      <p className="mt-2 text-xs text-muted">
        Price changes apply to new invoices only; issued invoices never change. Limits and module
        access are edited through the API (<code>PUT /platform/plans/:id/features</code>).
      </p>
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={`Edit ${edit?.name ?? ''}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setEdit(null)}>
              Cancel
            </button>
            <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
              Save
            </button>
          </>
        }
      >
        {edit && (
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Name">
              <input className="input" {...f('name')} />
            </Field>
            <Field label="GST %">
              <input className="input" type="number" {...f('tax_percent')} />
            </Field>
            <Field label="Monthly price (₹)">
              <input className="input" type="number" min={0} step="0.01" {...f('price_monthly')} />
            </Field>
            <Field label="Yearly price (₹)">
              <input className="input" type="number" min={0} step="0.01" {...f('price_yearly')} />
            </Field>
            <Field label="Trial days">
              <input className="input" type="number" min={0} {...f('trial_days')} />
            </Field>
            <label className="flex items-center gap-2 pt-6">
              <input
                type="checkbox"
                checked={edit.is_public}
                onChange={(e) => setEdit({ ...edit, is_public: e.target.checked })}
              />
              Visible to tenants
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={edit.is_active}
                onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })}
              />
              Active
            </label>
          </div>
        )}
      </Modal>
    </>
  );
}

function Ops() {
  const { toast } = useToast();
  const [out, setOut] = useState('');
  const dispatch = useAppDispatch();
  const [running, setRunning] = useState(false);
  const run = {
    isPending: running,
    mutate: (p: string) => {
      setRunning(true);
      dispatch(runPlatformBillingOp(p))
        .unwrap()
        .then((r) => {
          setOut(JSON.stringify(r));
          toast('success', 'Done');
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setRunning(false));
    },
  };
  const loadEvents = () => void dispatch(fetchPlatformWebhookEvents());
  useEffect(loadEvents, [dispatch]);
  const ev = asQuery(useAppSelector(selectPlatformBilling).events, loadEvents);
  return (
    <>
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-4">
        <button
          className="btn-light"
          disabled={run.isPending}
          onClick={() => run.mutate('run-lifecycle')}
        >
          Run lifecycle now
        </button>
        <button
          className="btn-light"
          disabled={run.isPending}
          onClick={() => run.mutate('reconcile')}
        >
          Reconcile Razorpay
        </button>
        {out && <code className="text-xs text-muted">{out}</code>}
      </div>
      <div className="card overflow-x-auto">
        <div className="border-b border-line p-3 font-medium text-heading">Webhook events</div>
        {ev.isLoading ? (
          <Skeleton rows={3} />
        ) : !ev.data?.length ? (
          <Empty title="No webhook events" />
        ) : (
          <Grid
            label="Webhook events"
            rows={ev.data}
            columns={[
              { key: 'received_at', title: 'Received', render: (e: any) => date(e.received_at) },
              { key: 'event_type', title: 'Type' },
              {
                key: 'status',
                title: 'Status',
                render: (e: any) => <Badge tone={tone(e.status)}>{e.status}</Badge>,
              },
              { key: 'attempts', title: 'Tries', dataType: 'number' },
              {
                key: 'error',
                title: 'Error',
                render: (e: any) => <span className="text-xs text-danger">{e.error}</span>,
              },
            ]}
          />
        )}
      </div>
    </>
  );
}
