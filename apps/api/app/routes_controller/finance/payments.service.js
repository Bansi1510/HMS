// Fee payments. The payment table is an append-only ledger: money in = kind 'payment', money out = kind 'refund' (linked to the
// original). A payment is spread over the student's oldest outstanding invoices (or one chosen invoice); never more than owed.
const { FeePayment, FeePaymentAllocation, FeeInvoice, Student } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, audit, scopeOf } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const {
  t,
  lockRow,
  needRow,
  nextNo,
  studentMap,
  hostelMap,
  studentIdsLike,
  D,
  str,
} = require('./finance.common');
const { like } = require('../../helpers/tenantSql');

const dto = (p, sm, hm) => ({
  id: p.id,
  receipt_no: p.receiptNo,
  student_id: p.studentId,
  student_name: sm?.get(p.studentId)?.name,
  admission_no: sm?.get(p.studentId)?.admissionNo,
  hostel_id: p.hostelId,
  hostel_name: hm?.get(p.hostelId) || null,
  kind: p.kind,
  amount: p.amount,
  mode: p.mode,
  reference: p.reference,
  note: p.note,
  refund_of_id: p.refundOfId,
  created_at: p.created_at,
});
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    studentId: q.studentId || undefined,
    kind: ['payment', 'refund'].includes(q.kind) ? q.kind : undefined,
    mode: q.mode || undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'fee_payment.view');
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.from) and.push({ created_at: { [Op.gte]: new Date(`${q.from}T00:00:00.000Z`) } });
  if (q.to)
    and.push({
      created_at: { [Op.lt]: new Date(new Date(`${q.to}T00:00:00.000Z`).getTime() + 86400000) },
    });
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { receiptNo: { [Op.iLike]: l } },
        { reference: { [Op.iLike]: l } },
        { studentId: { [Op.in]: await studentIdsLike(ctx, l) } },
      ],
    });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await FeePayment.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const sm = await studentMap(
    ctx,
    rows.map((r) => r.studentId),
  );
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  return { rows: rows.map((r) => dto(r, sm, hm)), meta: { page: p, limit, total: count } };
}
async function get(ctx, perms, id) {
  const p = await FeePayment.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!p) throw notFound('Payment not found');
  needRow(perms, 'fee_payment.view', p.hostelId);
  const sm = await studentMap(ctx, [p.studentId]);
  const hm = await hostelMap(ctx, [p.hostelId]);
  const allocs = await FeePaymentAllocation.findAll({
    where: { organizationId: ctx.organizationId, paymentId: id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  const invs = await FeeInvoice.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: allocs.map((a) => a.invoiceId) } },
    attributes: ['id', 'invoiceNo'],
    ...t(ctx),
  });
  const im = new Map(invs.map((i) => [i.id, i.invoiceNo]));
  const refunds = await FeePayment.findAll({
    where: { organizationId: ctx.organizationId, refundOfId: id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  return {
    ...dto(p, sm, hm),
    allocations: allocs.map((a) => ({
      invoice_id: a.invoiceId,
      invoice_no: im.get(a.invoiceId),
      amount: a.amount,
    })),
    refunds: refunds.map((r) => ({
      id: r.id,
      receipt_no: r.receiptNo,
      amount: r.amount,
      note: r.note,
      created_at: r.created_at,
    })),
    refunded: str(refunds.reduce((a, r) => a.plus(D(r.amount)), D(0))),
  };
}
const status = (total, paid) =>
  D(paid).lte(0) ? 'open' : D(paid).gte(D(total)) ? 'paid' : 'partial';

async function collect(ctx, perms, d) {
  const s = await Student.findOne({
    where: { id: d.studentId, organizationId: ctx.organizationId },
    attributes: ['id', 'hostelId'],
    ...t(ctx),
  });
  if (!s) throw notFound('Student not found');
  needRow(perms, 'fee_payment.collect_payment', s.hostelId);
  // lock the open invoices so two cashiers cannot over-collect the same dues
  const invoices = await FeeInvoice.findAll({
    where: {
      organizationId: ctx.organizationId,
      studentId: s.id,
      status: { [Op.in]: ['open', 'partial'] },
      ...(d.invoiceId ? { id: d.invoiceId } : {}),
    },
    order: [
      ['due_date', 'ASC'],
      ['created_at', 'ASC'],
    ],
    ...lockRow(ctx),
  });
  if (!invoices.length) throw unprocessable('There is no outstanding invoice to pay');
  const outstanding = invoices.reduce((a, i) => a.plus(D(i.total).minus(D(i.paidAmount))), D(0));
  if (D(d.amount).gt(outstanding))
    throw unprocessable(`Amount exceeds the outstanding balance (${str(outstanding)})`);
  const payment = await FeePayment.create(
    {
      organizationId: ctx.organizationId,
      receiptNo: await nextNo(ctx, 'fee_receipt', 'RCT'),
      studentId: s.id,
      hostelId: s.hostelId || null,
      kind: 'payment',
      amount: d.amount,
      mode: d.mode,
      reference: d.reference || null,
      note: d.note || null,
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  let left = D(d.amount);
  for (const inv of invoices) {
    if (left.lte(0)) break;
    const due = D(inv.total).minus(D(inv.paidAmount));
    const part = left.lt(due) ? left : due;
    const paid = D(inv.paidAmount).plus(part);
    await FeePaymentAllocation.create(
      {
        organizationId: ctx.organizationId,
        paymentId: payment.id,
        invoiceId: inv.id,
        amount: str(part),
      },
      t(ctx),
    );
    await inv.update({ paidAmount: str(paid), status: status(inv.total, paid) }, t(ctx));
    left = left.minus(part);
  }
  await audit(ctx, 'collect', 'fee_payment', payment.id, null, {
    receipt: payment.receiptNo,
    amount: d.amount,
    mode: d.mode,
    studentId: s.id,
  });
  return get(ctx, perms, payment.id);
}

async function refund(ctx, perms, id, d) {
  const p = await FeePayment.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!p) throw notFound('Payment not found');
  needRow(perms, 'fee_payment.refund_payment', p.hostelId);
  // the payment table is append-only (no UPDATE grant, so it cannot be row-locked): serialize refunds through the student row
  await Student.findOne({
    where: { id: p.studentId, organizationId: ctx.organizationId },
    attributes: ['id'],
    paranoid: false,
    ...lockRow(ctx),
  });
  if (p.kind !== 'payment') throw unprocessable('Only a payment can be refunded');
  const prior = await FeePayment.findAll({
    where: { organizationId: ctx.organizationId, refundOfId: id },
    ...t(ctx),
  });
  const refundable = D(p.amount).minus(prior.reduce((a, r) => a.plus(D(r.amount)), D(0)));
  if (D(d.amount).gt(refundable))
    throw unprocessable(`Amount exceeds the refundable balance (${str(refundable)})`);
  // net amount this payment still holds on each invoice (its allocations minus earlier refunds' allocations)
  const allocs = await FeePaymentAllocation.findAll({
    where: {
      organizationId: ctx.organizationId,
      paymentId: { [Op.in]: [id, ...prior.map((r) => r.id)] },
    },
    order: [['created_at', 'DESC']],
    ...t(ctx),
  });
  const held = new Map();
  for (const a of allocs)
    held.set(
      a.invoiceId,
      (held.get(a.invoiceId) || D(0)).plus(a.paymentId === id ? D(a.amount) : D(a.amount).neg()),
    );
  const refundRow = await FeePayment.create(
    {
      organizationId: ctx.organizationId,
      receiptNo: await nextNo(ctx, 'fee_receipt', 'RFD'),
      studentId: p.studentId,
      hostelId: p.hostelId,
      kind: 'refund',
      amount: d.amount,
      mode: d.mode || p.mode,
      reference: d.reference || null,
      note: d.reason,
      refundOfId: id,
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  let left = D(d.amount);
  // newest allocation first: the most recently settled invoice is reopened first
  const order = [...new Set(allocs.filter((a) => a.paymentId === id).map((a) => a.invoiceId))];
  for (const invId of order) {
    if (left.lte(0)) break;
    const can = held.get(invId) || D(0);
    if (can.lte(0)) continue;
    const part = left.lt(can) ? left : can;
    const inv = await FeeInvoice.findOne({
      where: { id: invId, organizationId: ctx.organizationId },
      ...lockRow(ctx),
    });
    const paid = D(inv.paidAmount).minus(part);
    await FeePaymentAllocation.create(
      {
        organizationId: ctx.organizationId,
        paymentId: refundRow.id,
        invoiceId: invId,
        amount: str(part),
      },
      t(ctx),
    );
    await inv.update({ paidAmount: str(paid), status: status(inv.total, paid) }, t(ctx));
    left = left.minus(part);
  }
  await audit(ctx, 'refund', 'fee_payment', id, null, {
    receipt: refundRow.receiptNo,
    amount: d.amount,
    reason: d.reason,
  });
  return get(ctx, perms, refundRow.id);
}
module.exports = { list, get, collect, refund };
