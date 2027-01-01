const { Op } = require('sequelize');
const {
  PermissionGroup,
  PermissionModule,
  PermissionRight,
  RbacAuditLog,
} = require('../../db/models');
const { isRegistered, isReserved, RESERVED_PREFIXES } = require('@hms/shared');
const { notFound, badRequest, conflict, unprocessable } = require('../../../utils/lib/errors');
const { assertNoDependents } = require('../../helpers/dependents');

const audit = (ctx, action, entity, entityId, before, after) =>
  RbacAuditLog.create(
    {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action,
      entity,
      entityId,
      before,
      after: ctx.impersonatedBy ? { ...(after || {}), impersonatedBy: ctx.impersonatedBy } : after,
    },
    { transaction: ctx.transaction },
  );

const KINDS = {
  group: { model: PermissionGroup, name: 'Group' },
  module: { model: PermissionModule, name: 'Module' },
  right: { model: PermissionRight, name: 'Right' },
};
const plain = (r) => (r ? r.get({ plain: true }) : r);

/** Full tree visible to the org (platform rows + own rows). RLS already restricts rows. */
async function tree(ctx, { includeInactive = false } = {}) {
  const where = includeInactive ? {} : { isActive: true };
  const groups = await PermissionGroup.findAll({
    where,
    order: [
      ['sortOrder', 'ASC'],
      ['name', 'ASC'],
    ],
    transaction: ctx.transaction,
    include: [
      {
        model: PermissionModule,
        as: 'modules',
        where,
        required: false,
        include: [{ model: PermissionRight, as: 'rights', where, required: false }],
      },
    ],
  });
  const out = groups.map(plain);
  for (const g of out) {
    g.modules.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const m of g.modules) m.rights.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return out;
}

async function getOwn(ctx, kind, id) {
  const row = await KINDS[kind].model.findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (!row) throw notFound(`${KINDS[kind].name} not found`); // system rows look "not found" => cannot be edited by tenants
  return row;
}
const codeOk = (code) => {
  if (RESERVED_PREFIXES.some((p) => code.startsWith(p)))
    throw badRequest(`Code "${code}" is reserved`);
};
async function dupCheck(ctx, model, where, label) {
  const dup = await model.findOne({
    where: { ...where, organizationId: { [Op.or]: [null, ctx.organizationId] } },
    transaction: ctx.transaction,
  });
  if (dup) throw conflict(`${label} already exists`);
}

async function createGroup(ctx, d) {
  codeOk(d.code);
  await dupCheck(ctx, PermissionGroup, { code: d.code }, 'Group code');
  const row = await PermissionGroup.create(
    { ...d, organizationId: ctx.organizationId, isSystem: false },
    { transaction: ctx.transaction },
  );
  await audit(ctx, 'create', 'permission_group', row.id, null, plain(row));
  return plain(row);
}
async function createModule(ctx, d) {
  codeOk(d.code);
  const group = await PermissionGroup.findOne({
    where: { id: d.groupId, organizationId: { [Op.or]: [null, ctx.organizationId] } },
    transaction: ctx.transaction,
  });
  if (!group) throw notFound('Group not found');
  // A tenant module may never reuse a system module code (that would shadow platform permission keys).
  await dupCheck(ctx, PermissionModule, { code: d.code }, 'Module code');
  const row = await PermissionModule.create(
    { ...d, organizationId: ctx.organizationId, isSystem: false },
    { transaction: ctx.transaction },
  );
  await audit(ctx, 'create', 'permission_module', row.id, null, plain(row));
  return plain(row);
}
async function createRight(ctx, d) {
  const mod = await PermissionModule.findOne({
    where: { id: d.moduleId, organizationId: { [Op.or]: [null, ctx.organizationId] } },
    transaction: ctx.transaction,
  });
  if (!mod) throw notFound('Module not found');
  if (isReserved(`${mod.code}.${d.action}`)) throw badRequest('Reserved permission namespace');
  const existing = await PermissionRight.findOne({
    where: {
      moduleId: mod.id,
      action: d.action,
      organizationId: { [Op.or]: [null, ctx.organizationId] },
    },
    transaction: ctx.transaction,
  });
  if (existing) throw conflict('Right already exists for this module');
  // Enforceable only if the backend really implements this exact policy key.
  const row = await PermissionRight.create(
    {
      ...d,
      organizationId: ctx.organizationId,
      isSystem: false,
      isEnforced: isRegistered(`${mod.code}.${d.action}`),
    },
    { transaction: ctx.transaction },
  );
  await audit(ctx, 'create', 'permission_right', row.id, null, plain(row));
  return plain(row);
}

async function update(ctx, kind, id, patch) {
  const row = await getOwn(ctx, kind, id);
  const before = plain(row);
  // code/action/parents are immutable after creation; they define the permission key.
  const {
    code: _c,
    action: _a,
    organizationId: _o,
    isSystem: _s,
    isEnforced: _e,
    moduleId: _m,
    ...safe
  } = patch;
  if (kind === 'module' && safe.groupId) {
    const g = await PermissionGroup.findOne({
      where: { id: safe.groupId, organizationId: { [Op.or]: [null, ctx.organizationId] } },
      transaction: ctx.transaction,
    });
    if (!g) throw notFound('Group not found');
  }
  await row.update(safe, { transaction: ctx.transaction });
  await audit(ctx, 'update', `permission_${kind}`, id, before, plain(row));
  return plain(row);
}
/** "Delete" = deactivate (rows may be referenced by role grants and history). */
async function deactivate(ctx, kind, id) {
  const row = await getOwn(ctx, kind, id);
  if (!row.isActive) return plain(row);
  await assertNoDependents(ctx, `permission_${kind}`, id, row.name);
  await row.update({ isActive: false }, { transaction: ctx.transaction });
  await audit(ctx, 'deactivate', `permission_${kind}`, id, { isActive: true }, { isActive: false });
  return plain(row);
}
async function reorder(ctx, kind, ids) {
  let i = 0;
  for (const id of ids) {
    const [n] = await KINDS[kind].model.update(
      { sortOrder: ++i * 10 },
      { where: { id, organizationId: ctx.organizationId }, transaction: ctx.transaction },
    );
    if (!n) throw notFound(`${KINDS[kind].name} ${id} not found`);
  }
  await audit(ctx, 'reorder', `permission_${kind}`, null, null, { ids });
  return { reordered: ids.length };
}
module.exports = {
  tree,
  createGroup,
  createModule,
  createRight,
  update,
  deactivate,
  reorder,
  audit,
  unprocessable,
};
