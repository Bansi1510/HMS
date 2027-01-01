const { assertNoDependents } = require('../../helpers/dependents');
const { Vendor, PurchaseOrder, Asset } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, unique } = require('../../helpers/tenantSql');
const { clean, Op, destroyRow } = require('../../helpers/query');
const { t } = require('../attendance/attendance.common');

const dto = (v) => ({
  id: v.id,
  name: v.name,
  contact_person: v.contactPerson,
  mobile: v.mobile,
  email: v.email,
  address: v.address,
  gstin: v.gstin,
  is_active: v.isActive,
  created_at: v.created_at,
});
async function list(ctx, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    isActive: q.active ? ['1', 'true'].includes(q.active) : undefined,
  });
  const l = like(q.q);
  if (l)
    where[Op.or] = [
      { name: { [Op.iLike]: l } },
      { contactPerson: { [Op.iLike]: l } },
      { mobile: { [Op.iLike]: l } },
    ];
  const { rows, count } = await Vendor.findAndCountAll({
    where,
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(dto), meta: { page: p, limit, total: count } };
}
async function must(ctx, id) {
  const v = await Vendor.findOne({ where: { id, organizationId: ctx.organizationId }, ...t(ctx) });
  if (!v) throw notFound('Vendor not found');
  return v;
}
const get = async (ctx, id) => dto(await must(ctx, id));
async function create(ctx, d) {
  const v = await unique(
    () =>
      Vendor.create({ ...d, organizationId: ctx.organizationId, createdBy: ctx.userId }, t(ctx)),
    'A vendor with this name already exists',
  );
  await audit(ctx, 'create', 'vendor', v.id, null, { name: d.name });
  return dto(v);
}
async function update(ctx, id, d) {
  const v = await must(ctx, id);
  const before = dto(v);
  await unique(() => v.update(d, t(ctx)), 'A vendor with this name already exists');
  await audit(ctx, 'update', 'vendor', id, before, d);
  return dto(v);
}
async function remove(ctx, id) {
  const v = await must(ctx, id);
  await assertNoDependents(ctx, 'vendor', id, v.name);
  await destroyRow(ctx, Vendor, id, 'Vendor not found');
  await audit(ctx, 'delete', 'vendor', id, { name: v.name }, null);
  return { id };
}
module.exports = { list, get, create, update, remove };
