// Shared bits of the finance module (fees, payments, fines, expenses, ledger). Sequelize models only.
const { Op } = require('sequelize');
const { Student, Hostel } = require('../../db/models');
const { D, str } = require('../billing/money');
const { financialYear } = require('../billing/periods');
const { forbidden } = require('../../../utils/lib/errors');
const { needHostel } = require('../../helpers/tenantSql');
const { nextSequence } = require('../../db/dbFunctions');

const t = (ctx) => ({ transaction: ctx.transaction });
const lockRow = (ctx) => ({ transaction: ctx.transaction, lock: ctx.transaction.LOCK.UPDATE });
const today = () => new Date().toISOString().slice(0, 10);
/** Row access: a record with a hostel needs the right for that hostel; one without needs the org-wide right. */
const needRow = (perms, key, hostelId) => {
  if (hostelId) needHostel(perms, key, hostelId);
  else if (!perms.can(key))
    throw forbidden('Organization-wide permission is required for this record');
};
/** Next number in the series for this financial year, e.g. INV/2026-27/00012 (gap-free-ish, allocated by next_sequence()). */
const nextNo = async (ctx, scope, prefix) =>
  `${prefix}/${financialYear()}/${String(await nextSequence(ctx, scope, financialYear())).padStart(5, '0')}`;
/** id -> { name, admissionNo, hostelId } for display columns (soft-deleted students stay visible on old records). */
async function studentMap(ctx, ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const rows = await Student.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: list } },
    attributes: ['id', 'fullName', 'admissionNo', 'hostelId'],
    paranoid: false,
    ...t(ctx),
  });
  return new Map(
    rows.map((s) => [s.id, { name: s.fullName, admissionNo: s.admissionNo, hostelId: s.hostelId }]),
  );
}
async function hostelMap(ctx, ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const rows = await Hostel.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: list } },
    attributes: ['id', 'name'],
    paranoid: false,
    ...t(ctx),
  });
  return new Map(rows.map((h) => [h.id, h.name]));
}
/** Student ids whose name / admission number matches the search text. */
async function studentIdsLike(ctx, pattern) {
  const rows = await Student.findAll({
    where: {
      organizationId: ctx.organizationId,
      [Op.or]: [{ fullName: { [Op.iLike]: pattern } }, { admissionNo: { [Op.iLike]: pattern } }],
    },
    attributes: ['id'],
    paranoid: false,
    limit: 500,
    ...t(ctx),
  });
  return rows.map((r) => r.id);
}
const sum = (rows, key) => rows.reduce((a, r) => a.plus(D(r[key])), D(0));
module.exports = {
  t,
  lockRow,
  today,
  needRow,
  nextNo,
  studentMap,
  hostelMap,
  studentIdsLike,
  sum,
  D,
  str,
};
