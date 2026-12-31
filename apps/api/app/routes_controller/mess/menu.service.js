const { MessMenu } = require('../../db/models');
const { audit, needHostel } = require('../../helpers/tenantSql');
const { t, mustHostel } = require('../attendance/attendance.common');

const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'];
/** The weekly menu of one hostel as 7 days x 4 meals (day 0 = Sunday). */
async function get(ctx, perms, q) {
  needHostel(perms, 'mess_menu.view', q.hostelId);
  const h = await mustHostel(ctx, q.hostelId);
  const rows = await MessMenu.findAll({
    where: { organizationId: ctx.organizationId, hostelId: q.hostelId },
    ...t(ctx),
  });
  const at = new Map(rows.map((r) => [`${r.dayOfWeek}:${r.meal}`, r.items]));
  return {
    hostel: { id: h.id, name: h.name },
    days: [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
      day_of_week: dow,
      meals: Object.fromEntries(MEALS.map((m) => [m, at.get(`${dow}:${m}`) || ''])),
    })),
  };
}
/** Saves the given slots; an empty text clears the slot. */
async function save(ctx, perms, d) {
  needHostel(perms, 'mess_menu.edit', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  let saved = 0;
  for (const e of d.entries) {
    const where = {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      dayOfWeek: e.dayOfWeek,
      meal: e.meal,
    };
    const row = await MessMenu.findOne({ where, ...t(ctx) });
    if (!e.items) {
      if (row) {
        await row.destroy(t(ctx));
        saved++;
      }
    } else if (row) {
      if (row.items !== e.items) {
        await row.update({ items: e.items, updatedBy: ctx.userId }, t(ctx));
        saved++;
      }
    } else {
      await MessMenu.create({ ...where, items: e.items, updatedBy: ctx.userId }, t(ctx));
      saved++;
    }
  }
  if (saved) await audit(ctx, 'update', 'mess_menu', d.hostelId, null, { slots: saved });
  return { saved };
}
module.exports = { get, save };
