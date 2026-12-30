// Billing period arithmetic in UTC with end-of-month clamping (Jan 31 + 1 month = Feb 28/29).
function addMonths(date, n) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
const addCycle = (date, cycle) => addMonths(date, cycle === 'yearly' ? 12 : 1);
const addDays = (date, n) => new Date(new Date(date).getTime() + n * 86400000);
/** Financial-year label for invoice numbering, e.g. 2026-27 (April start). */
function financialYear(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const start = m >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
module.exports = { addMonths, addCycle, addDays, financialYear };
