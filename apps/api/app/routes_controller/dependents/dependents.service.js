// Read-only preflight for "safe delete": does this record still have child data? Same registry the delete services enforce.
const models = require('../../db/models');
const { ENTITIES, findDependents, blockedMessage } = require('../../helpers/dependents');
const { needHostel } = require('../../helpers/tenantSql');
const { notFound } = require('../../../utils/lib/errors');

async function check(ctx, perms, entity, id) {
  const def = ENTITIES[entity];
  const row = await models[def.model].findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (!row) throw notFound('Record not found');
  if (row.hostelId) needHostel(perms, `${def.module}.delete`, row.hostelId);
  const dependents = await findDependents(ctx, entity, id);
  return {
    entity,
    id,
    canDelete: dependents.length === 0,
    dependents,
    message: dependents.length ? blockedMessage(entity, dependents) : null,
  };
}
module.exports = { check };
