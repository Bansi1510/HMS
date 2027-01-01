const { Op } = require('sequelize');
const { StaffMember } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { t, lockRow } = require('../attendance/attendance.common');

const monthStart = (period) => `${period}-01`;
const daysInMonth = (period) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const monthEnd = (period) => `${period}-${String(daysInMonth(period)).padStart(2, '0')}`;
const thisMonth = () => new Date().toISOString().slice(0, 7);

async function mustStaff(ctx, id, lock) {
  const s = await StaffMember.findOne({
    where: { id, organizationId: ctx.organizationId },
    paranoid: false,
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!s) throw notFound('Staff member not found');
  return s;
}
/** Active staff of a hostel (id -> row). */
async function activeStaff(ctx, hostelId, ids) {
  const rows = await StaffMember.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId,
      status: 'active',
      ...(ids ? { id: { [Op.in]: ids } } : {}),
    },
    order: [['fullName', 'ASC']],
    ...t(ctx),
  });
  return rows;
}
const locked = () => unprocessable('Salary for this month is already approved or paid');
module.exports = { monthStart, monthEnd, daysInMonth, thisMonth, mustStaff, activeStaff, locked };
