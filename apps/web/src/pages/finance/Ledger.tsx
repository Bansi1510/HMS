import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchLedger } from '../../slices/ledger/thunk';
import { selectLedger } from '../../slices/ledger/reducer';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../components/ui/Common';
import { useOptions } from '../../hooks/useOptions';
import { day, inr, tone } from './shared';

const firstOfMonth = () => new Date().toISOString().slice(0, 8) + '01';
const Stat = ({ label, value, accent }: { label: string; value: string; accent?: string }) => (
  <div className="card p-4">
    <div className="text-xs uppercase text-muted">{label}</div>
    <div className={`mt-1 text-xl font-semibold ${accent ?? ''}`}>{inr(value)}</div>
  </div>
);
export default function Ledger() {
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [hostelId, setHostelId] = useState('');
  const hostels = useOptions('/hostels', (r) => r.name);
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectLedger);
  const load = useCallback(
    () => void dispatch(fetchLedger({ from, to, hostelId })),
    [dispatch, from, to, hostelId],
  );
  useEffect(load, [load]);
  return (
    <>
      <PageHeader title="Money Ledger" trail={['Finance']} />
      <div className="mb-3 flex flex-wrap gap-2">
        <input
          className="input max-w-[10rem]"
          type="date"
          aria-label="From"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <input
          className="input max-w-[10rem]"
          type="date"
          aria-label="To"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Select
          className="input max-w-[14rem]"
          aria-label="Hostel"
          value={hostelId}
          onChange={(e) => setHostelId(e.target.value)}
        >
          <option value="">All hostels</option>
          {hostels.opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>
      {q.status === 'error' ? (
        <ErrorState error={q.error} retry={load} />
      ) : !q.data ? (
        <Skeleton />
      ) : (
        <>
          <div className="mb-3 grid gap-3 sm:grid-cols-4">
            <Stat label="Collected" value={q.data.summary.collected} accent="text-success" />
            <Stat label="Refunded" value={q.data.summary.refunded} />
            <Stat label="Expenses (approved)" value={q.data.summary.expenses} />
            <Stat label="Net" value={q.data.summary.net} accent="text-primary" />
          </div>
          <div className="card">
            <Grid
              label="Ledger"
              empty="No money moved in this period"
              rows={q.data.entries.map((e: any, i: number) => ({ ...e, id: `${i}` }))}
              columns={[
                { key: 'date', title: 'Date', render: (e: any) => day(e.date) },
                {
                  key: 'type',
                  title: 'Type',
                  render: (e: any) => <Badge tone={tone(e.type)}>{e.type}</Badge>,
                },
                {
                  key: 'ref',
                  title: 'Reference',
                  render: (e: any) => <span className="font-mono text-xs">{e.ref}</span>,
                },
                { key: 'description', title: 'Description', render: (e: any) => e.description },
                { key: 'hostel', title: 'Hostel', render: (e: any) => e.hostel_name || '—' },
                {
                  key: 'credit',
                  title: 'Money in',
                  align: 'right',
                  render: (e: any) => (Number(e.credit) ? inr(e.credit) : ''),
                },
                {
                  key: 'debit',
                  title: 'Money out',
                  align: 'right',
                  render: (e: any) => (Number(e.debit) ? inr(e.debit) : ''),
                },
              ]}
            />
          </div>
          {q.data.truncated && (
            <p className="mt-2 text-xs text-muted">
              Showing the latest 300 entries; totals above cover the whole period.
            </p>
          )}
        </>
      )}
    </>
  );
}
