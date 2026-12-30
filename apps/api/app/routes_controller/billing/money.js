// Decimal-safe money helpers. Never use JS floats for amounts.
const Decimal = require('decimal.js');
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });
const D = (v) => new Decimal(v ?? 0);
const r2 = (v) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const str = (v) => r2(v).toFixed(2);
const paise = (v) => r2(v).times(100).toNumber(); // exact integer for gateways

/** price_per_period -> { listPrice, credit, subtotal, tax, total } all 2-dp strings (tax on the net subtotal). */
function priceInvoice({ listPrice, credit = 0, taxPercent }) {
  const list = r2(listPrice);
  const cr = Decimal.min(r2(credit), list);
  const subtotal = list.minus(cr);
  const tax = r2(subtotal.times(D(taxPercent)).div(100));
  return {
    listPrice: str(list),
    credit: str(cr),
    subtotal: str(subtotal),
    tax: str(tax),
    total: str(subtotal.plus(tax)),
  };
}
/** Value of the unused part of a paid period (by whole days; never negative). */
function unusedCredit({ paidSubtotal, periodStart, periodEnd, now = new Date() }) {
  const total = Math.max(1, Math.round((new Date(periodEnd) - new Date(periodStart)) / 86400000));
  const left = Math.min(total, Math.max(0, Math.floor((new Date(periodEnd) - now) / 86400000)));
  return r2(D(paidSubtotal).times(left).div(total));
}
module.exports = { Decimal, D, r2, str, paise, priceInvoice, unusedCredit };
