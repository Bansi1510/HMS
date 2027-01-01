// Operations blocks: staff & payroll, complaints & maintenance, inventory & assets. Each block is computed only when
// `allow(key)` returns a where-fragment (the caller holds the matching dashboard.view_<key> right); otherwise it is absent.
const { Op, fn, col, where: sqlWhere } = require('sequelize');
const Decimal = require('decimal.js');
const {
  StaffMember,
  StaffAttendance,
  SalarySlip,
  Complaint,
  MaintenanceRequest,
  InventoryItem,
  Asset,
} = require('../../db/models');
const { countBy } = require('../../helpers/query');

const ymd = (d) => d.toISOString().slice(0, 10);
const n = (v) => Number(v) || 0;

async function opsInsights(ctx, allow) {
  const t = { transaction: ctx.transaction };
  const org = { organizationId: ctx.organizationId };
  const today = ymd(new Date());
  const period = today.slice(0, 7);
  const out = {};

  const st = allow('staff');
  if (st) {
    const active = await StaffMember.count({ where: { ...org, ...st, status: 'active' }, ...t });
    const att = await StaffAttendance.findAll({
      where: { ...org, ...st, attendanceDate: today },
      attributes: ['status', [fn('count', col('id')), 'n']],
      group: ['status'],
      raw: true,
      ...t,
    });
    const slips = await SalarySlip.findAll({
      where: { ...org, ...st, period, status: { [Op.in]: ['draft', 'approved', 'paid'] } },
      attributes: ['status', 'netAmount'],
      raw: true,
      ...t,
    });
    const sum = (f) =>
      slips
        .filter(f)
        .reduce((a, r) => a.plus(r.netAmount), new Decimal(0))
        .toFixed(2);
    const present = n(att.find((r) => r.status === 'present')?.n);
    out.staff = {
      active,
      byDesignation: Object.entries(
        await countBy(StaffMember, { ...org, ...st, status: 'active' }, 'designation', ctx),
      ).map(([designation, c]) => ({ designation, n: c })),
      today: {
        marked: att.reduce((a, r) => a + n(r.n), 0),
        present,
        absent: n(att.find((r) => r.status === 'absent')?.n),
      },
      payroll: {
        period,
        total: sum(() => true),
        paid: sum((r) => r.status === 'paid'),
        pending: sum((r) => r.status !== 'paid'),
        slips: slips.length,
      },
    };
  }

  const mt = allow('maintenance');
  if (mt) {
    const open = { [Op.in]: ['open', 'in_progress'] };
    const cBy = await countBy(Complaint, { ...org, ...mt }, 'status', ctx);
    const cPri = await countBy(Complaint, { ...org, ...mt, status: open }, 'priority', ctx);
    const mOpen = { [Op.in]: ['requested', 'approved', 'in_progress'] };
    const mBy = await countBy(MaintenanceRequest, { ...org, ...mt }, 'status', ctx);
    const est = await MaintenanceRequest.findAll({
      where: { ...org, ...mt, status: mOpen },
      attributes: [[fn('coalesce', fn('sum', col('estimated_cost')), 0), 'v']],
      raw: true,
      ...t,
    });
    out.maintenance = {
      complaints: {
        open: n(cBy.open),
        in_progress: n(cBy.in_progress),
        resolved: n(cBy.resolved),
        closed: n(cBy.closed),
        openByPriority: Object.entries(cPri).map(([priority, c]) => ({ priority, n: c })),
      },
      workOrders: {
        requested: n(mBy.requested),
        approved: n(mBy.approved),
        in_progress: n(mBy.in_progress),
        completed: n(mBy.completed),
        overdue: await MaintenanceRequest.count({
          where: { ...org, ...mt, status: mOpen, scheduledOn: { [Op.lt]: today } },
          ...t,
        }),
        pendingCost: new Decimal(est[0]?.v || 0).toFixed(2),
      },
    };
  }

  const inv = allow('inventory');
  if (inv) {
    const low = await InventoryItem.findAll({
      where: {
        ...org,
        ...inv,
        isActive: true,
        minStock: { [Op.gt]: 0 },
        [Op.and]: [sqlWhere(col('current_stock'), Op.lte, col('min_stock'))],
      },
      attributes: ['id', 'name', 'unit', 'currentStock', 'minStock'],
      order: [['name', 'ASC']],
      limit: 6,
      ...t,
    });
    const lowCount = await InventoryItem.count({
      where: {
        ...org,
        ...inv,
        isActive: true,
        minStock: { [Op.gt]: 0 },
        [Op.and]: [sqlWhere(col('current_stock'), Op.lte, col('min_stock'))],
      },
      ...t,
    });
    const aBy = await countBy(Asset, { ...org, ...inv }, 'status', ctx);
    out.inventory = {
      items: await InventoryItem.count({ where: { ...org, ...inv, isActive: true }, ...t }),
      lowStockCount: lowCount,
      lowStock: low.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        current: String(i.currentStock),
        min: String(i.minStock),
      })),
      assets: {
        in_use: n(aBy.in_use),
        in_store: n(aBy.in_store),
        under_repair: n(aBy.under_repair),
        disposed: n(aBy.disposed),
      },
    };
  }
  return out;
}
module.exports = { opsInsights };
