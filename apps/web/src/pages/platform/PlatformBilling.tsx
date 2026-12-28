import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { usePlatform } from './PlatformApp';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Empty, ErrorState, Field, PageHeader, Skeleton, Spinner, errMsg } from '../../components/ui/Common';

const inr = (v: string | number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
const date = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const tone = (s: string) => (({ active: 'success', trialing: 'info', past_due: 'warning', expired: 'danger', cancelled: 'danger', paid: 'success', issued: 'warning', void: 'muted', succeeded: 'success', pending: 'warning', approved: 'success', rejected: 'danger', mismatch: 'danger', failed: 'danger', processed: 'success', received: 'muted', ignored: 'muted' }) as Record<string, any>)[s] || 'muted';
const TABS = ['Manual payments', 'Subscriptions', 'Plans', 'Payments', 'Invoices', 'Operations'] as const;

export default function PlatformBilling() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Manual payments');
  const { admin } = usePlatform();
  return (<>
    <PageHeader title="Billing" />
    <div className="mb-4 flex flex-wrap gap-1 border-b border-line" role="tablist">{TABS.filter((t) => t !== 'Operations' || admin.role === 'super_admin').map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`-mb-px border-b-2 px-4 py-2 font-medium ${tab === t ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`} onClick={() => setTab(t)}>{t}</button>)}</div>
    {tab === 'Manual payments' && <Manual />}{tab === 'Subscriptions' && <Subs />}{tab === 'Plans' && <Plans />}
    {tab === 'Payments' && <Table path="/payments" cols={[['organization_name', 'Organization'], ['invoice_number', 'Invoice'], ['method', 'Method'], ['amount', 'Amount', inr], ['status', 'Status', (v) => <Badge tone={tone(v)}>{v}</Badge>], ['created_at', 'Created', date]]} />}
    {tab === 'Invoices' && <Table path="/invoices" cols={[['invoice_number', 'Invoice'], ['organization_name', 'Organization'], ['kind', 'Type'], ['total', 'Total', inr], ['status', 'Status', (v) => <Badge tone={tone(v)}>{v}</Badge>], ['issued_at', 'Issued', date]]} />}
    {tab === 'Operations' && <Ops />}
  </>);
}

function Table({ path, cols }: { path: string; cols: [string, string, ((v: any) => any)?][] }) {
  const q = useQuery({ queryKey: ['pb', path], queryFn: () => papi<any[]>(path) });
  if (q.isLoading) return <Skeleton />; if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  return <div className="card overflow-x-auto">{!q.data?.length ? <Empty /> : <table className="w-full"><thead><tr>{cols.map(([, h]) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{q.data.map((r, i) => <tr key={r.id ?? i}>{cols.map(([k, , f]) => <td key={k} className="td">{f ? f(r[k]) : r[k]}</td>)}</tr>)}</tbody></table>}</div>;
}

function Manual() {
  const { admin } = usePlatform(); const { toast } = useToast(); const qc = useQueryClient();
  const [status, setStatus] = useState('pending'); const [sel, setSel] = useState<any>(null); const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['pb-manual', status], queryFn: () => papi<any[]>(`/manual-payments?status=${status}`) });
  const act = useMutation({ mutationFn: (d: 'approve' | 'reject') => papi(`/manual-payments/${sel.id}/${d}`, { body: { note: note || undefined } }), onSuccess: (_r, d) => { toast('success', d === 'approve' ? 'Approved — plan activated' : 'Rejected'); setSel(null); setNote(''); void qc.invalidateQueries({ queryKey: ['pb-manual'] }); void qc.invalidateQueries({ queryKey: ['p-dash'] }); }, onError: (e) => toast('error', errMsg(e)) });
  const proof = async () => { try { window.open((await papi<any>(`/manual-payments/${sel.id}/proof`)).url, '_blank', 'noopener,noreferrer'); } catch (e) { toast('error', errMsg(e)); } };
  return (<>
    <div className="mb-3 flex gap-2">{['pending', 'approved', 'rejected'].map((s) => <button key={s} className={`btn-sm capitalize ${status === s ? 'btn-primary' : 'btn-light'}`} onClick={() => setStatus(s)}>{s}</button>)}</div>
    {q.isLoading ? <Skeleton /> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : (
      <div className="card overflow-x-auto">{!q.data?.length ? <Empty title={`No ${status} payments`} /> : <table className="w-full"><thead><tr><th className="th">Organization</th><th className="th">Invoice</th><th className="th">Plan</th><th className="th">Reference</th><th className="th text-right">Amount</th><th className="th">Submitted</th><th className="th" /></tr></thead>
        <tbody>{q.data.map((r) => <tr key={r.id}><td className="td font-medium text-heading">{r.organization_name}</td><td className="td">{r.invoice_number}</td><td className="td">{r.plan_name}</td><td className="td font-mono text-xs">{r.reference}</td><td className="td text-right">{inr(r.amount)}</td><td className="td">{date(r.created_at)}</td><td className="td text-right"><button className="btn-light btn-sm" onClick={() => setSel(r)}>Review</button></td></tr>)}</tbody></table>}</div>)}
    <Modal open={!!sel} onClose={() => setSel(null)} title="Review manual payment" footer={sel?.status === 'pending' && admin.role === 'super_admin' ? <><button className="btn-light text-danger" disabled={act.isPending || note.trim().length < 5} onClick={() => act.mutate('reject')}>Reject</button><button className="btn-primary" disabled={act.isPending} onClick={() => act.mutate('approve')}>{act.isPending ? <Spinner /> : 'Approve & activate'}</button></> : undefined}>
      {sel && <><dl className="mb-3 grid grid-cols-2 gap-2 text-sm"><dt className="text-muted">Organization</dt><dd>{sel.organization_name}</dd><dt className="text-muted">Invoice total</dt><dd>{inr(sel.invoice_total)}</dd><dt className="text-muted">Paid amount</dt><dd>{inr(sel.amount)}</dd><dt className="text-muted">Reference</dt><dd className="font-mono">{sel.reference}</dd><dt className="text-muted">Paid on</dt><dd>{date(sel.paid_on)}</dd>{sel.note && <><dt className="text-muted">Note</dt><dd>{sel.note}</dd></>}{sel.review_note && <><dt className="text-muted">Review note</dt><dd>{sel.review_note}</dd></>}</dl>
        {sel.proof_file_id && <button className="btn-light btn-sm mb-3" onClick={() => void proof()}>View proof (opens a 5-minute link)</button>}
        {sel.status === 'pending' && (admin.role === 'super_admin' ? <Field label="Note (required to reject)"><input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field> : <p className="text-sm text-muted">Support admins can view but not decide.</p>)}</>}
    </Modal></>);
}

function Subs() {
  const { admin } = usePlatform(); const { toast } = useToast(); const qc = useQueryClient();
  const [status, setStatus] = useState(''); const [ext, setExt] = useState<any>(null); const [days, setDays] = useState(7); const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['pb-subs', status], queryFn: () => papi<any[]>(`/subscriptions${status ? `?status=${status}` : ''}`) });
  const go = useMutation({ mutationFn: () => papi(`/organizations/${ext.organization_id}/subscription/extend`, { body: { days, reason } }), onSuccess: () => { toast('success', 'Subscription extended'); setExt(null); setReason(''); void qc.invalidateQueries({ queryKey: ['pb-subs'] }); }, onError: (e) => toast('error', errMsg(e)) });
  return (<>
    <select className="input mb-3 max-w-[200px]" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['trialing', 'active', 'past_due', 'expired', 'cancelled'].map((s) => <option key={s}>{s}</option>)}</select>
    {q.isLoading ? <Skeleton /> : q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : <div className="card overflow-x-auto">{!q.data?.length ? <Empty /> : <table className="w-full"><thead><tr><th className="th">Organization</th><th className="th">Plan</th><th className="th">Status</th><th className="th">Cycle</th><th className="th">Period ends</th><th className="th" /></tr></thead>
      <tbody>{q.data.map((s) => <tr key={s.id}><td className="td font-medium text-heading">{s.organization_name}</td><td className="td">{s.plan_name}</td><td className="td"><Badge tone={tone(s.status)}>{s.status.replace('_', ' ')}</Badge></td><td className="td capitalize">{s.billing_cycle}</td><td className="td">{date(s.status === 'trialing' ? s.trial_ends_at : s.current_period_end)}</td><td className="td text-right">{admin.role === 'super_admin' && <button className="btn-light btn-sm" onClick={() => setExt(s)}>Extend</button>}</td></tr>)}</tbody></table>}</div>}
    <Modal open={!!ext} onClose={() => setExt(null)} title={`Extend — ${ext?.organization_name ?? ''}`} footer={<><button className="btn-light" onClick={() => setExt(null)}>Cancel</button><button className="btn-primary" disabled={go.isPending || reason.trim().length < 5} onClick={() => go.mutate()}>Extend</button></>}>
      <Field label="Days" required><input className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
      <Field label="Reason (audited)" required><input className="input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field></Modal></>);
}

function Plans() {
  const { admin } = usePlatform(); const { toast } = useToast(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pb-plans'], queryFn: () => papi<any[]>('/plans') });
  const [edit, setEdit] = useState<any>(null);
  const save = useMutation({ mutationFn: () => papi(`/plans/${edit.id}`, { method: 'PATCH', body: { name: edit.name, priceMonthly: edit.price_monthly, priceYearly: edit.price_yearly, taxPercent: Number(edit.tax_percent), trialDays: Number(edit.trial_days), isPublic: edit.is_public, isActive: edit.is_active } }), onSuccess: () => { toast('success', 'Plan updated'); setEdit(null); void qc.invalidateQueries({ queryKey: ['pb-plans'] }); }, onError: (e) => toast('error', errMsg(e)) });
  if (q.isLoading) return <Skeleton />; if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const f = (k: string) => ({ value: edit[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEdit({ ...edit, [k]: e.target.value }) });
  return (<>
    <div className="card overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Plan</th><th className="th text-right">Monthly</th><th className="th text-right">Yearly</th><th className="th">GST</th><th className="th">Trial</th><th className="th">Limits</th><th className="th">Status</th><th className="th" /></tr></thead>
      <tbody>{q.data!.map((p) => <tr key={p.id}><td className="td font-medium text-heading">{p.name}<div className="text-xs text-muted">{p.code}</div></td><td className="td text-right">{inr(p.price_monthly)}</td><td className="td text-right">{inr(p.price_yearly)}</td><td className="td">{Number(p.tax_percent)}%</td><td className="td">{p.trial_days}d</td>
        <td className="td text-xs">{p.features.filter((x: any) => x.kind === 'limit').map((x: any) => `${x.key.replace('max_', '')}: ${x.value ?? '∞'}`).join(' · ')}</td><td className="td"><Badge tone={p.is_active ? 'success' : 'muted'}>{p.is_active ? 'active' : 'inactive'}</Badge></td>
        <td className="td text-right">{admin.role === 'super_admin' && <button className="btn-light btn-sm" onClick={() => setEdit({ ...p })}>Edit</button>}</td></tr>)}</tbody></table></div>
    <p className="mt-2 text-xs text-muted">Price changes apply to new invoices only; issued invoices never change. Limits and module access are edited through the API (<code>PUT /platform/plans/:id/features</code>).</p>
    <Modal open={!!edit} onClose={() => setEdit(null)} title={`Edit ${edit?.name ?? ''}`} footer={<><button className="btn-light" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>Save</button></>}>
      {edit && <div className="grid gap-x-3 sm:grid-cols-2"><Field label="Name"><input className="input" {...f('name')} /></Field><Field label="GST %"><input className="input" type="number" {...f('tax_percent')} /></Field>
        <Field label="Monthly price (₹)"><input className="input" type="number" min={0} step="0.01" {...f('price_monthly')} /></Field><Field label="Yearly price (₹)"><input className="input" type="number" min={0} step="0.01" {...f('price_yearly')} /></Field>
        <Field label="Trial days"><input className="input" type="number" min={0} {...f('trial_days')} /></Field>
        <label className="flex items-center gap-2 pt-6"><input type="checkbox" checked={edit.is_public} onChange={(e) => setEdit({ ...edit, is_public: e.target.checked })} />Visible to tenants</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />Active</label></div>}
    </Modal></>);
}

function Ops() {
  const { toast } = useToast(); const [out, setOut] = useState('');
  const run = useMutation({ mutationFn: (p: string) => papi<any>(`/billing/${p}`, { body: {} }), onSuccess: (r) => { setOut(JSON.stringify(r)); toast('success', 'Done'); }, onError: (e) => toast('error', errMsg(e)) });
  const ev = useQuery({ queryKey: ['pb-events'], queryFn: () => papi<any[]>('/webhook-events') });
  return (<>
    <div className="card mb-4 flex flex-wrap items-center gap-2 p-4"><button className="btn-light" disabled={run.isPending} onClick={() => run.mutate('run-lifecycle')}>Run lifecycle now</button><button className="btn-light" disabled={run.isPending} onClick={() => run.mutate('reconcile')}>Reconcile Razorpay</button>{out && <code className="text-xs text-muted">{out}</code>}</div>
    <div className="card overflow-x-auto"><div className="border-b border-line p-3 font-medium text-heading">Webhook events</div>{ev.isLoading ? <Skeleton rows={3} /> : !ev.data?.length ? <Empty title="No webhook events" /> : <table className="w-full"><thead><tr><th className="th">Received</th><th className="th">Type</th><th className="th">Status</th><th className="th">Tries</th><th className="th">Error</th></tr></thead><tbody>{ev.data.map((e) => <tr key={e.id}><td className="td">{date(e.received_at)}</td><td className="td">{e.event_type}</td><td className="td"><Badge tone={tone(e.status)}>{e.status}</Badge></td><td className="td">{e.attempts}</td><td className="td text-xs text-danger">{e.error}</td></tr>)}</tbody></table>}</div></>);
}
