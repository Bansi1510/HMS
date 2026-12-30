// Fee invoices. Amounts and lines are immutable (DB trigger); a wrong invoice is cancelled and re-issued.
// Rent invoices are generated per hostel and month from live allocations + active fee structures + open fines.
const {
  FeeInvoice,
  FeeInvoiceLine,
  FeePayment,
  FeePaymentAllocation,
  FeeStructure,
  FeeCategory,
  Fine,
  Student,
  Hostel,
  BedAllocation,
  Room,
} = require('../../db/models');
const { notFound, unprocessable, conflict } = require('../../../utils/lib/errors');
const { page, like, unique, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const {
  t,
  lockRow,
  today,
  needRow,
  nextNo,
  studentMap,
  hostelMap,
  studentIdsLike,
  D,
  str,
} = require('./finance.common');

const dto = (i, sm, hm) => {
  const balance = D(i.total).minus(D(i.paidAmount));
  return {
    id: i.id,
    invoice_no: i.invoiceNo,
    student_id: i.studentId,
    student_name: sm?.get(i.studentId)?.name,
    admission_no: sm?.get(i.studentId)?.admissionNo,
    hostel_id: i.hostelId,
    hostel_name: hm?.get(i.hostelId) || null,
    kind: i.kind,
    period: i.period,
    due_date: i.dueDate,
    total: i.total,
    paid_amount: i.paidAmount,
    balance: str(balance),
    status: i.status,
    overdue: ['open', 'partial'].includes(i.status) && String(i.dueDate) < today(),
    cancel_reason: i.cancelReason,
    created_at: i.created_at,
  };
};
async function decorate(ctx, rows) {
  const sm = await studentMap(
    ctx,
    rows.map((r) => r.studentId),
  );
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  return rows.map((r) => dto(r, sm, hm));
}

async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    studentId: q.studentId || undefined,
    period: q.period || undefined,
    status: ['open', 'partial', 'paid', 'cancelled'].includes(q.status) ? q.status : undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'fee_invoice.view');
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.overdue === 'true')
    and.push({ status: { [Op.in]: ['open', 'partial'] }, dueDate: { [Op.lt]: today() } });
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { invoiceNo: { [Op.iLike]: l } },
        { studentId: { [Op.in]: await studentIdsLike(ctx, l) } },
      ],
    });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await FeeInvoice.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function mustInvoice(ctx, id, opts = {}) {
  const i = await FeeInvoice.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(opts.lock ? lockRow(ctx) : t(ctx)),
  });
  if (!i) throw notFound('Invoice not found');
  return i;
}
async function get(ctx, perms, id) {
  const i = await mustInvoice(ctx, id);
  needRow(perms, 'fee_invoice.view', i.hostelId);
  const [out] = await decorate(ctx, [i]);
  const lines = await FeeInvoiceLine.findAll({
    where: { organizationId: ctx.organizationId, invoiceId: id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  const allocs = await FeePaymentAllocation.findAll({
    where: { organizationId: ctx.organizationId, invoiceId: id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  const pays = await FeePayment.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: allocs.map((a) => a.paymentId) } },
    ...t(ctx),
  });
  const pm = new Map(pays.map((x) => [x.id, x]));
  return {
    ...out,
    lines: lines.map((l) => ({
      id: l.id,
      description: l.description,
      amount: l.amount,
      category_id: l.categoryId,
    })),
    payments: allocs.map((a) => ({
      payment_id: a.paymentId,
      receipt_no: pm.get(a.paymentId)?.receiptNo,
      kind: pm.get(a.paymentId)?.kind,
      mode: pm.get(a.paymentId)?.mode,
      amount: a.amount,
      at: a.created_at,
    })),
  };
}

/** Creates one invoice with its lines; marks the fines it bills. Caller has validated access. */
async function issue(ctx, { student, kind, period = null, dueDate, lines, fineIds = [] }) {
  const total = lines.reduce((a, l) => a.plus(D(l.amount)), D(0));
  if (total.lte(0)) throw unprocessable('An invoice needs a total greater than zero');
  const invoiceNo = await nextNo(ctx, 'fee_invoice', 'INV');
  const inv = await unique(
    () =>
      FeeInvoice.create(
        {
          organizationId: ctx.organizationId,
          invoiceNo,
          studentId: student.id,
          hostelId: student.hostelId || null,
          kind,
          period,
          dueDate,
          total: str(total),
          paidAmount: '0.00',
          status: 'open',
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'An invoice for this student and period already exists',
  );
  await FeeInvoiceLine.bulkCreate(
    lines.map((l) => ({
      organizationId: ctx.organizationId,
      invoiceId: inv.id,
      categoryId: l.categoryId || null,
      description: l.description,
      amount: str(l.amount),
      fineId: l.fineId || null,
    })),
    t(ctx),
  );
  if (fineIds.length)
    await Fine.update(
      { status: 'invoiced', invoiceId: inv.id },
      {
        where: { organizationId: ctx.organizationId, id: { [Op.in]: fineIds }, status: 'open' },
        ...t(ctx),
      },
    );
  return inv;
}
const fineLines = (fines) =>
  fines.map((f) => ({
    description: `Fine: ${f.reason}`.slice(0, 200),
    amount: f.amount,
    fineId: f.id,
  }));

async function createManual(ctx, perms, d) {
  const s = await Student.findOne({
    where: { id: d.studentId, organizationId: ctx.organizationId },
    attributes: ['id', 'hostelId'],
    ...t(ctx),
  });
  if (!s) throw notFound('Student not found');
  needRow(perms, 'fee_invoice.add', s.hostelId);
  const catIds = [...new Set(d.lines.map((l) => l.categoryId).filter(Boolean))];
  if (
    catIds.length &&
    (await FeeCategory.count({
      where: { organizationId: ctx.organizationId, id: { [Op.in]: catIds } },
      ...t(ctx),
    })) !== catIds.length
  )
    throw unprocessable('Unknown fee category');
  let lines = d.lines;
  let fines = [];
  if (d.includeOpenFines) {
    fines = await Fine.findAll({
      where: { organizationId: ctx.organizationId, studentId: s.id, status: 'open' },
      ...lockRow(ctx),
    });
    lines = [...lines, ...fineLines(fines)];
  }
  const inv = await issue(ctx, {
    student: s,
    kind: 'manual',
    dueDate: d.dueDate,
    lines,
    fineIds: fines.map((f) => f.id),
  });
  await audit(ctx, 'create', 'fee_invoice', inv.id, null, {
    invoiceNo: inv.invoiceNo,
    total: inv.total,
    studentId: s.id,
  });
  return get(ctx, perms, inv.id);
}

/** Monthly rent run for one hostel: one invoice per student with a live allocation; safe to re-run (existing ones are skipped). */
async function generate(ctx, perms, d) {
  needHostel(perms, 'fee_invoice.add', d.hostelId);
  const hostel = await Hostel.findOne({
    where: { id: d.hostelId, organizationId: ctx.organizationId },
    attributes: ['id'],
    ...t(ctx),
  });
  if (!hostel) throw notFound('Hostel not found');
  const allocs = await BedAllocation.findAll({
    where: { organizationId: ctx.organizationId, hostelId: d.hostelId, status: 'active' },
    ...t(ctx),
  });
  const rooms = await Room.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: allocs.map((a) => a.roomId) } },
    attributes: ['id', 'roomTypeId'],
    paranoid: false,
    ...t(ctx),
  });
  const roomType = new Map(rooms.map((r) => [r.id, r.roomTypeId]));
  const structures = await FeeStructure.findAll({
    where: {
      organizationId: ctx.organizationId,
      status: 'active',
      frequency: 'monthly',
      [Op.or]: [{ hostelId: null }, { hostelId: d.hostelId }],
    },
    ...t(ctx),
  });
  const cats = new Map(
    (
      await FeeCategory.findAll({
        where: {
          organizationId: ctx.organizationId,
          id: { [Op.in]: structures.map((s) => s.categoryId) },
        },
        paranoid: false,
        ...t(ctx),
      })
    ).map((c) => [c.id, c.name]),
  );
  const have = new Set(
    (
      await FeeInvoice.findAll({
        where: {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          kind: 'rent',
          period: d.period,
          status: { [Op.ne]: 'cancelled' },
        },
        attributes: ['studentId'],
        ...t(ctx),
      })
    ).map((i) => i.studentId),
  );
  const openFines = await Fine.findAll({
    where: {
      organizationId: ctx.organizationId,
      studentId: { [Op.in]: allocs.map((a) => a.studentId) },
      status: 'open',
    },
    ...lockRow(ctx),
  });
  let created = 0;
  let skipped = 0;
  let billed = D(0);
  for (const a of allocs) {
    if (have.has(a.studentId)) {
      skipped++;
      continue;
    }
    const lines = [];
    if (D(a.rent).gt(0)) lines.push({ description: `Room rent ${d.period}`, amount: a.rent });
    for (const s of structures) {
      if (s.roomTypeId && s.roomTypeId !== roomType.get(a.roomId)) continue;
      if (D(s.amount).gt(0))
        lines.push({
          categoryId: s.categoryId,
          description: `${cats.get(s.categoryId) || 'Fee'} ${d.period}`,
          amount: s.amount,
        });
    }
    const fines = openFines.filter((f) => f.studentId === a.studentId);
    lines.push(...fineLines(fines));
    if (!lines.length) {
      skipped++;
      continue;
    }
    const inv = await issue(ctx, {
      student: { id: a.studentId, hostelId: d.hostelId },
      kind: 'rent',
      period: d.period,
      dueDate: d.dueDate,
      lines,
      fineIds: fines.map((f) => f.id),
    });
    billed = billed.plus(D(inv.total));
    created++;
  }
  await audit(ctx, 'generate', 'fee_invoice', d.hostelId, null, {
    period: d.period,
    created,
    skipped,
    billed: str(billed),
  });
  return { created, skipped, billed: str(billed) };
}

async function cancel(ctx, perms, id, d) {
  const i = await mustInvoice(ctx, id, { lock: true });
  needRow(perms, 'fee_invoice.cancel', i.hostelId);
  if (i.status === 'cancelled') throw conflict('Invoice is already cancelled');
  if (D(i.paidAmount).gt(0))
    throw unprocessable('Refund the payments on this invoice before cancelling it');
  await i.update({ status: 'cancelled', cancelReason: d.reason }, t(ctx));
  await Fine.update(
    { status: 'open', invoiceId: null },
    { where: { organizationId: ctx.organizationId, invoiceId: id }, ...t(ctx) },
  );
  await audit(
    ctx,
    'cancel',
    'fee_invoice',
    id,
    { status: 'open' },
    { status: 'cancelled', reason: d.reason },
  );
  return get(ctx, perms, id);
}
module.exports = { list, get, createManual, generate, cancel };
