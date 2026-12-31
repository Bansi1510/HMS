const { Op } = require('sequelize');
const { Student, Hostel } = require('../../db/models');
const { unprocessable } = require('../../../utils/lib/errors');

const t = (ctx) => ({ transaction: ctx.transaction });
const lockRow = (ctx) => ({ transaction: ctx.transaction, lock: ctx.transaction.LOCK.UPDATE });
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.parse(ymd) + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
async function studentMap(ctx, ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const rows = await Student.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: list } },
    attributes: ['id', 'fullName', 'admissionNo', 'hostelId', 'status'],
    paranoid: false,
    ...t(ctx),
  });
  return new Map(rows.map((s) => [s.id, s]));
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
/** Student ids whose name / admission number matches the search pattern. */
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
async function mustHostel(ctx, hostelId) {
  const h = await Hostel.findOne({
    where: { id: hostelId, organizationId: ctx.organizationId },
    attributes: ['id', 'name'],
    ...t(ctx),
  });
  if (!h) throw unprocessable('Unknown hostel');
  return h;
}
module.exports = {
  t,
  lockRow,
  today,
  addDays,
  daysBetween,
  studentMap,
  hostelMap,
  studentIdsLike,
  mustHostel,
};
