// Calendar-month helpers (UTC) used by the dashboards.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
/** The last n calendar months, oldest first: [{ label: 'Jan 26', ym: '2026-01', from, to }]. */
function lastMonths(n = 6, now = new Date()) {
  const cur = monthStart(now);
  return Array.from({ length: n }, (_, i) => {
    const from = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - (n - 1 - i), 1));
    return {
      label: `${MON[from.getUTCMonth()]} ${String(from.getUTCFullYear()).slice(2)}`,
      ym: `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}`,
      from,
      to: new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)),
    };
  });
}
/** Dashboard date range: 'month' (this calendar month), '30d' (last 30 days) or 'year' (this calendar year). */
const RANGES = ['month', '30d', 'year'];
function rangeStart(range = 'month', now = new Date()) {
  if (range === '30d') return new Date(now.getTime() - 30 * 86400000);
  if (range === 'year') return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  return monthStart(now);
}
module.exports = { MON, RANGES, monthStart, rangeStart, lastMonths };
