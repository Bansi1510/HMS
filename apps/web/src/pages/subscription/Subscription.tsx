import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { NavLink, useLocation } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  checkoutPlan,
  fetchPlans,
  fetchSubHistory,
  fetchSubInvoice,
  fetchSubInvoices,
  fetchSubPayments,
  fetchSubscription,
  payManual,
  payRazorpay,
  subscriptionAction,
} from '../../slices/subscription/thunk';
import {
  selectCurrent,
  selectPlans,
  selectSubHistory,
  selectSubInvoice,
  selectSubInvoices,
  selectSubPayments,
} from '../../slices/subscription/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal, Confirm } from '../../components/ui/Modal';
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

type Cycle = 'monthly' | 'yearly';
const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
const date = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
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
      created: 'muted',
      pending_verification: 'warning',
      rejected: 'danger',
      mismatch: 'danger',
      failed: 'danger',
      approved: 'success',
      pending: 'warning',
    }) as Record<string, any>
  )[s] || 'muted';
const label = (k: string) =>
  k.replace('max_', 'Max ').replace('storage_mb', 'Storage (MB)').replace(/_/g, ' ');

interface Plan {
  id: string;
  code: string;
  name: string;
  description?: string;
  price_monthly: string;
  price_yearly: string;
  tax_percent: string;
  trial_days: number;
  limits: Record<string, number | null>;
  groups: string[];
}
interface Current {
  status: string;
  billingCycle: Cycle;
  plan: { code: string; name: string };
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  graceEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  pendingPlan: { code: string; name: string } | null;
  usage: Record<string, { limit: number | null; used: number | null }>;
  openInvoices: {
    id: string;
    invoice_number: string;
    kind: string;
    total: string;
    due_at: string;
  }[];
  graceDays: number;
}
interface Invoice {
  id: string;
  invoice_number: string;
  kind: string;
  billing_cycle: string;
  period_start: string;
  period_end: string;
  list_price: string;
  credit_amount: string;
  subtotal: string;
  tax_percent: string;
  tax_amount: string;
  total: string;
  status: string;
  issued_at: string;
  due_at: string;
  paid_at?: string;
  plan_name: string;
  billTo?: any;
}

let rzp: Promise<void> | null = null;
const loadRazorpay = () =>
  (rzp ??= new Promise<void>((ok, bad) => {
    if ((window as any).Razorpay) return ok();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => ok();
    s.onerror = () => {
      rzp = null;
      bad(new Error('Could not load the payment window'));
    };
    document.head.appendChild(s);
  }));

const Tabs = () => {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const t = [
    ['/subscription', 'Plan & usage', 'subscription.view'],
    ['/subscription/invoices', 'Invoices', 'subscription_invoice.view'],
    ['/subscription/payments', 'Payments', 'subscription_payment.view'],
  ] as const;
  return (
    <div className="mb-4 flex gap-1 border-b border-line" role="tablist">
      {t
        .filter((x) => can(x[2]))
        .map(([to, name]) => (
          <NavLink
            key={to}
            end
            to={to}
            role="tab"
            aria-selected={pathname === to}
            className={({ isActive }) =>
              `-mb-px border-b-2 px-4 py-2 font-medium ${isActive ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`
            }
          >
            {name}
          </NavLink>
        ))}
    </div>
  );
};

/** Banner explaining a restricted account; shown above the page. */
export const StatusBanner = ({ c }: { c: Current }) => {
  const m: Record<string, [string, string]> = {
    trialing: ['info', `Free trial — ends ${date(c.trialEndsAt)}. Choose a plan to keep access.`],
    past_due: [
      'warning',
      `Payment overdue. Your account is read-only until you pay. Access ends ${date(c.graceEndsAt)}.`,
    ],
    expired: [
      'danger',
      'Your subscription has expired. Pay below to restore access — your data is safe.',
    ],
    cancelled: ['danger', 'Your subscription was cancelled. Choose a plan to continue.'],
  };
  if (c.cancelAtPeriodEnd && c.status === 'active')
    return (
      <div className="mb-4 rounded border border-warning bg-warning/10 p-3" role="status">
        Your plan will end on {date(c.currentPeriodEnd)} and will not renew.
      </div>
    );
  const x = m[c.status];
  if (!x) return null;
  return (
    <div
      className={`mb-4 rounded border p-3 ${x[0] === 'danger' ? 'border-danger bg-danger/10' : x[0] === 'warning' ? 'border-warning bg-warning/10' : 'border-info bg-info/10'}`}
      role="status"
    >
      {x[1]}
    </div>
  );
};

export default function Subscription() {
  const { pathname } = useLocation();
  return (
    <>
      <PageHeader title="Subscription" trail={['Subscription']} />
      <Tabs />
      {pathname.endsWith('/invoices') ? (
        <Invoices />
      ) : pathname.endsWith('/payments') ? (
        <Payments />
      ) : (
        <Overview />
      )}
    </>
  );
}

function Overview() {
  const { can, reloadMe } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [pay, setPay] = useState<Invoice | null>(null);
  const [cancel, setCancel] = useState(false);
  const cur = useAppSelector(selectCurrent);
  const plans = useAppSelector(selectPlans);
  const loadCur = useCallback(() => void dispatch(fetchSubscription()), [dispatch]);
  useEffect(() => {
    loadCur();
    void dispatch(fetchPlans());
  }, [dispatch, loadCur]);
  const refresh = () => {
    loadCur();
    void dispatch(fetchSubInvoices());
    void reloadMe();
  };
  const [picking, setPicking] = useState<string | null>(null);
  const checkout = {
    isPending: picking !== null,
    variables: picking,
    mutate: (planCode: string) => {
      setPicking(planCode);
      dispatch(checkoutPlan({ planCode, billingCycle: cycle }))
        .unwrap()
        .then((r: any) => {
          if (r.scheduled) {
            toast('success', `Downgrade to ${r.plan.name} scheduled for ${date(r.effectiveAt)}`);
            refresh();
          } else setPay(r.invoice);
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setPicking(null));
    },
  };
  const [acting, setActing] = useState(false);
  const act = {
    isPending: acting,
    mutate: (p: string) => {
      setActing(true);
      dispatch(subscriptionAction(p))
        .unwrap()
        .then(() => {
          toast('success', 'Updated');
          setCancel(false);
          refresh();
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setActing(false));
    },
  };
  if ((cur.status === 'loading' && !cur.data) || (plans.status === 'loading' && !plans.data.length))
    return <Skeleton rows={6} />;
  if (cur.status === 'error') return <ErrorState error={cur.error} retry={loadCur} />;
  if (!cur.data) return <Skeleton rows={6} />;
  const c = cur.data as Current;
  return (
    <>
      <StatusBanner c={c} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-1">
          <div className="text-xs font-medium uppercase text-muted">Current plan</div>
          <div className="mt-1 flex items-center gap-2 text-xl font-semibold text-heading">
            {c.plan.name}
            <Badge tone={tone(c.status)}>{c.status.replace('_', ' ')}</Badge>
          </div>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">
                {c.status === 'trialing' ? 'Trial ends' : 'Renews / ends'}
              </dt>
              <dd>{date(c.status === 'trialing' ? c.trialEndsAt : c.currentPeriodEnd)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Billing</dt>
              <dd className="capitalize">{c.billingCycle}</dd>
            </div>
            {c.pendingPlan && (
              <div className="flex justify-between">
                <dt className="text-muted">Switching to</dt>
                <dd>
                  {c.pendingPlan.name}{' '}
                  <button
                    className="text-xs text-primary underline"
                    onClick={() => act.mutate('downgrade/clear')}
                  >
                    undo
                  </button>
                </dd>
              </div>
            )}
          </dl>
          {c.openInvoices.map((i) => (
            <button
              key={i.id}
              className="btn-primary mt-3 w-full"
              onClick={() =>
                dispatch(fetchSubInvoice(i.id))
                  .unwrap()
                  .then((inv: any) => setPay(inv as Invoice))
                  .catch((e) => toast('error', errMsg(e)))
              }
            >
              Pay {i.invoice_number} · {inr(i.total)}
            </button>
          ))}
          {can('subscription.cancel') && c.status === 'active' && !c.cancelAtPeriodEnd && (
            <button className="btn-light mt-3 w-full text-danger" onClick={() => setCancel(true)}>
              Cancel at period end
            </button>
          )}
          {can('subscription.edit') && c.cancelAtPeriodEnd && c.status === 'active' && (
            <button className="btn-light mt-3 w-full" onClick={() => act.mutate('resume')}>
              Keep my subscription
            </button>
          )}
        </div>
        <div className="card p-5 lg:col-span-2">
          <div className="mb-3 font-medium text-heading">Usage</div>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(c.usage)
              .filter(([, u]) => u.used !== null)
              .map(([k, u]) => {
                const pct = u.limit
                  ? Math.min(100, Math.round(((u.used || 0) / u.limit) * 100))
                  : 0;
                return (
                  <div key={k}>
                    <div className="flex justify-between text-sm">
                      <span className="capitalize">{label(k)}</span>
                      <span>
                        {u.used} / {u.limit ?? 'Unlimited'}
                      </span>
                    </div>
                    <div
                      className="mt-1 h-2 rounded bg-page"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={label(k)}
                    >
                      <div
                        className={`h-2 rounded ${pct >= 90 ? 'bg-danger' : 'bg-primary'}`}
                        style={{ width: `${u.limit ? pct : 8}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
          {!Object.values(c.usage).some((u) => u.used !== null) && (
            <p className="text-muted">Usage appears here as you add branches and users.</p>
          )}
        </div>
      </div>
      {can('subscription.add') && (
        <>
          <div className="mb-3 mt-6 flex items-center justify-between">
            <h5 className="text-heading">Plans</h5>
            <div
              className="inline-flex rounded border border-line p-0.5"
              role="group"
              aria-label="Billing cycle"
            >
              {(['monthly', 'yearly'] as Cycle[]).map((x) => (
                <button
                  key={x}
                  className={`rounded px-3 py-1 text-sm capitalize ${cycle === x ? 'bg-primary text-white' : 'text-muted'}`}
                  aria-pressed={cycle === x}
                  onClick={() => setCycle(x)}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {(plans.data as Plan[]).map((p) => {
              const price = cycle === 'yearly' ? p.price_yearly : p.price_monthly;
              const mine = p.code === c.plan.code && ['active', 'past_due'].includes(c.status);
              return (
                <div
                  key={p.id}
                  className={`card flex flex-col p-5 ${mine ? 'ring-2 ring-primary' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <h5 className="text-heading">{p.name}</h5>
                    {mine && <Badge>Current</Badge>}
                  </div>
                  <div className="mt-2 text-2xl font-semibold text-heading">
                    {inr(price)}
                    <span className="text-sm font-normal text-muted">
                      /{cycle === 'yearly' ? 'year' : 'month'}
                    </span>
                  </div>
                  <div className="text-xs text-muted">+ {Number(p.tax_percent)}% GST</div>
                  <ul className="mt-3 flex-1 space-y-1 text-sm">
                    {Object.entries(p.limits).map(([k, v]) => (
                      <li key={k}>
                        • {v === null ? 'Unlimited' : v}{' '}
                        <span className="capitalize">{label(k).replace('Max ', '')}</span>
                      </li>
                    ))}
                    {p.groups
                      .filter(
                        (g) =>
                          ![
                            'dashboard',
                            'administration',
                            'subscription',
                            'infrastructure',
                            'students',
                            'allocation',
                            'finance',
                            'attendance',
                            'reports',
                            'master',
                            'settings',
                          ].includes(g),
                      )
                      .map((g) => (
                        <li key={g} className="capitalize">
                          • {g} module
                        </li>
                      ))}
                  </ul>
                  <button
                    className="btn-primary mt-4"
                    disabled={
                      checkout.isPending || (mine && c.status === 'active' && !c.currentPeriodEnd)
                    }
                    onClick={() => checkout.mutate(p.code)}
                  >
                    {checkout.isPending && checkout.variables === p.code ? (
                      <Spinner />
                    ) : mine ? (
                      'Renew'
                    ) : (
                      'Choose plan'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted">
            Upgrades are charged pro-rata for the unused time on your current plan. Downgrades take
            effect at the end of the paid period.
          </p>
        </>
      )}
      {pay && (
        <PayModal
          invoice={pay}
          onClose={() => {
            setPay(null);
            refresh();
          }}
        />
      )}
      <Confirm
        open={cancel}
        danger
        title="Cancel subscription"
        message={`Your plan stays active until ${date(c.currentPeriodEnd)}, then access stops. You can undo this any time before then.`}
        confirmText="Cancel at period end"
        busy={act.isPending}
        onConfirm={() => act.mutate('cancel')}
        onClose={() => setCancel(false)}
      />
    </>
  );
}

function PayModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [mode, setMode] = useState<'online' | 'manual'>('online');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(false);
  const [m, setM] = useState({
    reference: '',
    paidOn: new Date().toISOString().slice(0, 10),
    note: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [sent, setSent] = useState(false);
  const total = inr(invoice.total);
  const online = async () => {
    setBusy(true);
    try {
      const o = await dispatch(payRazorpay(invoice.id)).unwrap();
      await loadRazorpay();
      const R = (window as any).Razorpay;
      new R({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: o.currency,
        name: 'Hostel Management ERP',
        description: invoice.invoice_number,
        theme: { color: '#2563eb' },
        handler: async () => {
          // The signed webhook is the source of truth; we only wait for it.
          setWait(true);
          for (let i = 0; i < 20; i++) {
            await new Promise((r) => setTimeout(r, 2000));
            const s = (await dispatch(fetchSubscription()).unwrap()) as Current;
            if (s.openInvoices.every((x) => x.id !== invoice.id)) {
              toast('success', 'Payment confirmed');
              return onClose();
            }
          }
          setWait(false);
          toast(
            'info',
            'Payment received — confirmation is taking longer than usual. Your plan will activate automatically.',
          );
          onClose();
        },
        modal: { ondismiss: () => setBusy(false) },
      }).open();
    } catch (e) {
      toast('error', errMsg(e));
      setBusy(false);
    }
  };
  const manual = async () => {
    setBusy(true);
    try {
      await dispatch(
        payManual({
          id: invoice.id,
          file,
          body: {
            reference: m.reference.trim(),
            amount: Number(invoice.total),
            paidOn: new Date(m.paidOn).toISOString(),
            note: m.note || undefined,
          },
        }),
      ).unwrap();
      setSent(true);
    } catch (e) {
      toast('error', errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={`Pay ${invoice.invoice_number}`}
      onClose={onClose}
      footer={
        sent ? (
          <button className="btn-primary" onClick={onClose}>
            Done
          </button>
        ) : undefined
      }
    >
      {sent ? (
        <div className="py-6 text-center">
          <p className="font-medium text-heading">Payment submitted for verification</p>
          <p className="mt-1 text-muted">
            We will activate your plan as soon as the payment is confirmed. You will see the status
            on this page.
          </p>
        </div>
      ) : wait ? (
        <div className="py-8 text-center">
          <Spinner />
          <p className="mt-3 text-muted">Confirming your payment…</p>
        </div>
      ) : (
        <>
          <InvoiceLines i={invoice} />
          <div
            className="my-3 inline-flex rounded border border-line p-0.5"
            role="group"
            aria-label="Payment method"
          >
            {(['online', 'manual'] as const).map((x) => (
              <button
                key={x}
                className={`rounded px-3 py-1 text-sm ${mode === x ? 'bg-primary text-white' : 'text-muted'}`}
                aria-pressed={mode === x}
                onClick={() => setMode(x)}
              >
                {x === 'online' ? 'Pay online' : 'Bank / UPI transfer'}
              </button>
            ))}
          </div>
          {mode === 'online' ? (
            <button className="btn-primary w-full" disabled={busy} onClick={() => void online()}>
              {busy ? <Spinner /> : `Pay ${total} securely`}
            </button>
          ) : (
            <>
              <p className="mb-2 text-sm text-muted">
                Transfer exactly <b className="text-ink">{total}</b>, then enter the transaction
                reference. A platform admin verifies it, usually within one business day.
              </p>
              <Field label="Transaction / UTR reference" required>
                <input
                  className="input"
                  value={m.reference}
                  maxLength={100}
                  onChange={(e) => setM({ ...m, reference: e.target.value })}
                />
              </Field>
              <Field label="Payment date" required>
                <input
                  className="input"
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={m.paidOn}
                  onChange={(e) => setM({ ...m, paidOn: e.target.value })}
                />
              </Field>
              <Field label="Proof (screenshot or PDF)">
                <input
                  className="input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </Field>
              <Field label="Note">
                <input
                  className="input"
                  value={m.note}
                  maxLength={300}
                  onChange={(e) => setM({ ...m, note: e.target.value })}
                />
              </Field>
              <button
                className="btn-primary w-full"
                disabled={busy || m.reference.trim().length < 6}
                onClick={() => void manual()}
              >
                {busy ? <Spinner /> : 'Submit for verification'}
              </button>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

const InvoiceLines = ({ i }: { i: Invoice }) => (
  <table className="w-full text-sm">
    <tbody>
      <tr>
        <td className="py-1 text-muted">
          {i.plan_name ?? 'Plan'} · {i.billing_cycle} · {date(i.period_start)} –{' '}
          {date(i.period_end)}
        </td>
        <td className="py-1 text-right">{inr(i.list_price)}</td>
      </tr>
      {Number(i.credit_amount) > 0 && (
        <tr>
          <td className="py-1 text-muted">Credit for unused time on your current plan</td>
          <td className="py-1 text-right">− {inr(i.credit_amount)}</td>
        </tr>
      )}
      <tr>
        <td className="py-1 text-muted">GST @ {Number(i.tax_percent)}%</td>
        <td className="py-1 text-right">{inr(i.tax_amount)}</td>
      </tr>
      <tr className="border-t border-line font-semibold text-heading">
        <td className="py-1">Total</td>
        <td className="py-1 text-right">{inr(i.total)}</td>
      </tr>
    </tbody>
  </table>
);

function Invoices() {
  const { can } = useAuth();
  const [view, setView] = useState<string | null>(null);
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectSubInvoices);
  const oneSel = useAppSelector(selectSubInvoice);
  const loadList = useCallback(() => void dispatch(fetchSubInvoices()), [dispatch]);
  useEffect(loadList, [loadList]);
  useEffect(() => {
    if (view) void dispatch(fetchSubInvoice(view));
  }, [dispatch, view]);
  const one = { data: oneSel.data?.id === view ? (oneSel.data as Invoice) : null };
  if (q.status === 'loading' && !q.data.length) return <Skeleton />;
  if (q.status === 'error') return <ErrorState error={q.error} retry={loadList} />;
  return (
    <>
      <div className="card overflow-x-auto">
        {!q.data.length ? (
          <Empty title="No invoices yet" />
        ) : (
          <Grid
            label="Invoices"
            rows={q.data}
            columns={[
              {
                key: 'invoice_number',
                title: 'Invoice',
                render: (i: any) => <span className="font-medium">{i.invoice_number}</span>,
              },
              { key: 'plan_name', title: 'Plan' },
              {
                key: 'kind',
                title: 'Type',
                render: (i: any) => <span className="capitalize">{i.kind}</span>,
              },
              { key: 'issued_at', title: 'Issued', render: (i: any) => date(i.issued_at) },
              {
                key: 'total',
                title: 'Total',
                align: 'right',
                dataType: 'number',
                render: (i: any) => inr(i.total),
              },
              {
                key: 'status',
                title: 'Status',
                render: (i: any) => <Badge tone={tone(i.status)}>{i.status}</Badge>,
              },
              {
                key: '_actions',
                title: '',
                sortable: false,
                fixed: 'right',
                width: 90,
                align: 'right',
                render: (i: any) => (
                  <button className="btn-light btn-sm" onClick={() => setView(i.id)}>
                    View
                  </button>
                ),
              },
            ]}
          />
        )}
      </div>
      <Modal
        open={!!view}
        onClose={() => setView(null)}
        title="Tax invoice"
        wide
        footer={
          can('subscription_invoice.print') ? (
            <button className="btn-primary" onClick={() => window.print()}>
              Print
            </button>
          ) : undefined
        }
      >
        {!one.data ? (
          <Skeleton rows={4} />
        ) : (
          <div id="invoice-print">
            <div className="mb-3 flex justify-between">
              <div>
                <div className="text-lg font-semibold text-heading">Hostel Management ERP</div>
                <div className="text-sm text-muted">Tax invoice</div>
              </div>
              <div className="text-right text-sm">
                <div className="font-medium">{one.data.invoice_number}</div>
                <div className="text-muted">Issued {date(one.data.issued_at)}</div>
                <Badge tone={tone(one.data.status)}>{one.data.status}</Badge>
              </div>
            </div>
            <div className="mb-3 text-sm">
              <div className="text-muted">Billed to</div>
              <div className="font-medium">{one.data.billTo?.name}</div>
              <div>
                {[
                  one.data.billTo?.address,
                  one.data.billTo?.city,
                  one.data.billTo?.state,
                  one.data.billTo?.pincode,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
            </div>
            <InvoiceLines i={one.data} />
            {one.data.paid_at && (
              <p className="mt-2 text-sm text-muted">Paid on {date(one.data.paid_at)}</p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

function Payments() {
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectSubPayments);
  const h = useAppSelector(selectSubHistory);
  const loadList = useCallback(() => {
    void dispatch(fetchSubPayments());
    void dispatch(fetchSubHistory());
  }, [dispatch]);
  useEffect(loadList, [loadList]);
  if (q.status === 'loading' && !q.data.length) return <Skeleton />;
  if (q.status === 'error') return <ErrorState error={q.error} retry={loadList} />;
  return (
    <>
      <div className="card overflow-x-auto">
        {!q.data.length ? (
          <Empty title="No payments yet" />
        ) : (
          <Grid
            label="Payments"
            rows={q.data}
            columns={[
              {
                key: 'paid_at',
                title: 'Date',
                render: (p: any) => date(p.paid_at || p.created_at),
              },
              { key: 'invoice_number', title: 'Invoice' },
              {
                key: 'method',
                title: 'Method',
                render: (p: any) => <span className="capitalize">{p.method}</span>,
              },
              {
                key: 'amount',
                title: 'Amount',
                align: 'right',
                dataType: 'number',
                render: (p: any) => inr(p.amount),
              },
              {
                key: 'status',
                title: 'Status',
                render: (p: any) => (
                  <Badge tone={tone(p.status)}>{p.status.replace('_', ' ')}</Badge>
                ),
              },
              {
                key: 'failure_reason',
                title: 'Note',
                render: (p: any) => <span className="text-muted">{p.failure_reason}</span>,
              },
            ]}
          />
        )}
      </div>
      <h5 className="mb-2 mt-6 text-heading">Subscription history</h5>
      <div className="card overflow-x-auto">
        {h.data?.length ? (
          <Grid
            label="Subscription history"
            rows={h.data.map((e: any, i: number) => ({ __i: i, ...e }))}
            keyField="__i"
            columns={[
              { key: 'created_at', title: 'When', render: (e: any) => date(e.created_at) },
              {
                key: 'event',
                title: 'Event',
                render: (e: any) => (
                  <span className="capitalize">{String(e.event).replace(/_/g, ' ')}</span>
                ),
              },
              {
                key: 'to_status',
                title: 'Status',
                render: (e: any) =>
                  e.to_status ? (
                    <Badge tone={tone(e.to_status)}>{e.to_status.replace('_', ' ')}</Badge>
                  ) : null,
              },
            ]}
          />
        ) : (
          <Empty title="No history" />
        )}
      </div>
    </>
  );
}
