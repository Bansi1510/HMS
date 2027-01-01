const { assertNoDependents } = require('../../helpers/dependents');
const { StaffMember, Shift, OrganizationMember, SalarySlip } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow } = require('../../helpers/query');
const { t, hostelMap, mustHostel } = require('../attendance/attendance.common');
const { mustStaff } = require('./staff.common');

const dto = (s, hm, sm) => ({
  id: s.id,
  hostel_id: s.hostelId,
  hostel_name: hm?.get(s.hostelId) || null,
  user_id: s.userId,
  shift_id: s.shiftId,
  shift_name: s.shiftId ? sm?.get(s.shiftId) || null : null,
  employee_code: s.employeeCode,
  full_name: s.fullName,
  designation: s.designation,
  mobile: s.mobile,
  email: s.email,
  joining_date: s.joiningDate,
  status: s.status,
  base_salary: s.baseSalary,
  notes: s.notes,
});
async function decorate(ctx, rows) {
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  const shiftIds = [...new Set(rows.map((r) => r.shiftId).filter(Boolean))];
  const shifts = shiftIds.length
    ? await Shift.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: shiftIds } },
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const sm = new Map(shifts.map((s) => [s.id, s.name]));
  return rows.map((r) => dto(r, hm, sm));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    status: q.status || undefined,
    designation: q.designation || undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'staff.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { fullName: { [Op.iLike]: l } },
        { employeeCode: { [Op.iLike]: l } },
        { mobile: { [Op.iLike]: l } },
      ],
    });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await StaffMember.findAndCountAll({
    where,
    order: [['fullName', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function checkRefs(ctx, hostelId, d) {
  if (d.shiftId) {
    const s = await Shift.findOne({
      where: { id: d.shiftId, organizationId: ctx.organizationId, hostelId },
      ...t(ctx),
    });
    if (!s) throw unprocessable('Unknown shift for this hostel');
  }
  if (d.userId) {
    const m = await OrganizationMember.findOne({
      where: { organizationId: ctx.organizationId, userId: d.userId },
      ...t(ctx),
    });
    if (!m) throw unprocessable('That user is not a member of this organization');
  }
}
async function nextCode(ctx) {
  const n = await StaffMember.count({
    where: { organizationId: ctx.organizationId },
    paranoid: false,
    ...t(ctx),
  });
  return `EMP-${String(n + 1).padStart(4, '0')}`;
}
async function create(ctx, perms, d) {
  needHostel(perms, 'staff.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  await checkRefs(ctx, d.hostelId, d);
  const code = d.employeeCode || (await nextCode(ctx));
  const s = await unique(
    () =>
      StaffMember.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          userId: d.userId || null,
          shiftId: d.shiftId || null,
          employeeCode: code,
          fullName: d.fullName,
          designation: d.designation,
          mobile: d.mobile || null,
          email: d.email || null,
          joiningDate: d.joiningDate,
          status: 'active',
          baseSalary: d.baseSalary,
          notes: d.notes || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A staff member with this employee code already exists',
  );
  await audit(ctx, 'create', 'staff', s.id, null, { code, name: d.fullName });
  return (await decorate(ctx, [s]))[0];
}
async function update(ctx, perms, id, d) {
  const s = await mustStaff(ctx, id, true);
  if (s.deletedAt) throw notFound('Staff member not found');
  needHostel(perms, 'staff.edit', s.hostelId);
  await checkRefs(ctx, s.hostelId, d);
  const before = (await decorate(ctx, [s]))[0];
  const nullable = ['mobile', 'email', 'notes', 'shiftId', 'userId'];
  const patch = clean(d);
  for (const k of nullable) if (d[k] === null) patch[k] = null;
  await s.update(patch, t(ctx));
  await audit(ctx, 'update', 'staff', id, before, d);
  return (await decorate(ctx, [s]))[0];
}
async function remove(ctx, perms, id) {
  const s = await mustStaff(ctx, id, true);
  if (s.deletedAt) throw notFound('Staff member not found');
  needHostel(perms, 'staff.delete', s.hostelId);
  await assertNoDependents(ctx, 'staff', id, s.fullName);
  await destroyRow(ctx, StaffMember, id, 'Staff member not found');
  await audit(ctx, 'delete', 'staff', id, { name: s.fullName }, null);
  return { id };
}
module.exports = { list, create, update, remove };
