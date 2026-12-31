// Idempotent: upserts the SYSTEM permission catalogue (organization_id NULL) from packages/shared. Sequelize models only.
// Runs as the OWNER role (hms_app cannot write platform rows). Sets is_enforced from the code registry.
// Re-run after every deploy / when a phase implements new modules.
require('dotenv').config();
const { GROUPS, isRegistered } = require('@hms/shared');

const title = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** Find-or-create a system (organization-less) row by its natural key, then bring the other fields up to date. */
async function upsert(Model, key, values, transaction) {
  const row = await Model.findOne({ where: { organizationId: null, ...key }, transaction });
  if (!row)
    return Model.create(
      { organizationId: null, isSystem: true, ...key, ...values },
      { transaction },
    );
  return row.update(values, { transaction });
}
/** M = model set of an owner connection; transaction = the caller's transaction.  = group codes to sync (default: all). */
async function sync(M, transaction, only = null) {
  let gi = 0;
  for (const g of GROUPS) {
    gi += 1;
    if (only && !only.includes(g.code)) continue;
    const group = await upsert(
      M.PermissionGroup,
      { code: g.code },
      { name: g.name, icon: g.icon, sortOrder: gi * 10 },
      transaction,
    );
    let mi = 0;
    for (const m of g.modules) {
      const mod = await upsert(
        M.PermissionModule,
        { code: m.code },
        { groupId: group.id, name: m.name, routePath: m.route, icon: m.icon, sortOrder: ++mi * 10 },
        transaction,
      );
      let ai = 0;
      for (const a of m.actions) {
        await upsert(
          M.PermissionRight,
          { moduleId: mod.id, action: a },
          { name: title(a), sortOrder: ++ai * 10, isEnforced: isRegistered(`${m.code}.${a}`) },
          transaction,
        );
      }
    }
  }
}
module.exports = { sync };
if (require.main === module) {
  const { connectOwner } = require('../app/db/standalone');
  (async () => {
    const { sequelize, M } = connectOwner();
    await sequelize.transaction((t) => sync(M, t));
    const where = { organizationId: null };
    console.log('catalogue synced', {
      g: await M.PermissionGroup.count({ where }),
      m: await M.PermissionModule.count({ where }),
      r: await M.PermissionRight.count({ where }),
      e: await M.PermissionRight.count({ where: { ...where, isEnforced: true } }),
    });
    await sequelize.close();
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
