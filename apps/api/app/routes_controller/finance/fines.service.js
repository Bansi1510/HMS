const { Fine, Student } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const { t, lockRow, needRow, studentMap, hostelMap, studentIdsLike } = require('./finance.common');

const dto = (f, sm, hm) => ({
  id: f.id,
  student_id: f.studentId,
  student_name: sm?.get(f.studentId)?.name,
  admission_no: sm?.get(f.studentId)?.admissionNo,
  hostel_id: f.hostelId,
  hostel_name: hm?.get(f.hostelId) || null,
  amount: f.amount,
  reason: f.reason,
  status: f.status,
  invoice_id: f.invoiceId,
  waive_reason: f.waiveReason,
  created_at: f.created_at,
});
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
    status: ['open', 'invoiced', 'waived'].includes(q.status) ? q.status : undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'fine.view');
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { reason: { [Op.iLike]: l } },
        { studentId: { [Op.in]: await studentIdsLike(ctx, l) } },
      ],
    });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Fine.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function create(ctx, perms, d) {
  const s = await Student.findOne({
    where: { id: d.studentId, organizationId: ctx.organizationId },
    attributes: ['id', 'hostelId'],
    ...t(ctx),
  });
  if (!s) throw notFound('Student not found');
  needRow(perms, 'fine.add', s.hostelId);
  const f = await Fine.create(
    {
      organizationId: ctx.organizationId,
      studentId: s.id,
      hostelId: s.hostelId || null,
      amount: d.amount,
      reason: d.reason,
      status: 'open',
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'fine', f.id, null, d);
  return (await decorate(ctx, [f]))[0];
}
async function waive(ctx, perms, id, d) {
  const f = await Fine.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...lockRow(ctx),
  });
  if (!f) throw notFound('Fine not found');
  needRow(perms, 'fine.waive_fine', f.hostelId);
  if (f.status !== 'open') throw unprocessable(`A ${f.status} fine cannot be waived`);
  await f.update(
    { status: 'waived', waivedBy: ctx.userId, waivedAt: new Date(), waiveReason: d.reason },
    t(ctx),
  );
  await audit(ctx, 'waive', 'fine', id, { status: 'open' }, { status: 'waived', reason: d.reason });
  return (await decorate(ctx, [f]))[0];
}
module.exports = { list, create, waive };
