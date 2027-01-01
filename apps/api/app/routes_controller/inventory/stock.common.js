// The one place that changes an item's stock: every change writes a ledger row (stock_movements) and stock can never go negative.
const Decimal = require('decimal.js');
const { StockMovement } = require('../../db/models');
const { unprocessable } = require('../../../utils/lib/errors');
const { t } = require('../attendance/attendance.common');

const q3 = (d) => new Decimal(d).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
/**
 * `item` must be a row locked FOR UPDATE inside the request transaction (see lockRow), so parallel requests queue on the item
 * and the balance check below is race-free. delta: signed Decimal-able (+in / -out).
 */
async function applyMovement(ctx, item, m) {
  const delta = q3(m.delta);
  if (delta.isZero()) throw unprocessable('Quantity cannot be zero');
  const balance = new Decimal(item.currentStock).plus(delta);
  if (balance.isNegative())
    throw unprocessable(
      `Not enough stock: only ${new Decimal(item.currentStock).toString()} ${item.unit} of ${item.name} available`,
    );
  await item.update({ currentStock: balance.toFixed(3) }, t(ctx));
  return StockMovement.create(
    {
      organizationId: ctx.organizationId,
      hostelId: item.hostelId,
      itemId: item.id,
      type: m.type,
      quantity: delta.toFixed(3),
      balanceAfter: balance.toFixed(3),
      unitCost: new Decimal(m.unitCost ?? item.unitCost ?? 0).toFixed(2),
      reference: m.reference || null,
      reason: m.reason || null,
      movedOn: m.movedOn,
      purchaseOrderId: m.purchaseOrderId || null,
      reversesMovementId: m.reversesMovementId || null,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
}
module.exports = { applyMovement, q3 };
