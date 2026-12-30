'use strict';
// Scaffolds one tenant resource in the project's layout (same idea as the College ERP generator):
//   app/db/migrations/<ts>-<table>.js            migration (composite-FK ready, RLS + updated_at trigger)
//   app/db/models/<Model>.model.js               Sequelize model (one file per table)
//   app/routes_controller/<route>/index.js       routes
//   app/routes_controller/<route>/lib/{validation,controller,service}.js
// Usage: node generate-crud.js            (edit CONFIG below first), then register the route in app/routes.js and the model in app/db/models/index.js
const fs = require('fs');
const path = require('path');

/* ---------------- CONFIG (change only this) ---------------- */
const config = {
  model: 'Amenity',
  table: 'amenities',
  route: 'amenity',
  permission: 'amenity',
  soft: true,
  fields: [
    {
      name: 'name',
      col: 'name',
      type: 'STRING(100)',
      sql: 'varchar(100) NOT NULL',
      zod: 'z.string().trim().min(1).max(100)',
      required: true,
    },
  ],
};
/* ----------------------------------------------------------- */

const BASE = process.cwd();
const kebab = config.table.replace(/_/g, '-');
const model = config.model;
const w = (rel, body) => {
  const f = path.join(BASE, rel);
  if (fs.existsSync(f)) {
    console.log('exists, skipped:', rel);
    return;
  }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
  console.log('created', rel);
};
const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const ts = new Date().toISOString().replace(/\D/g, '').slice(0, 14);

w(
  `app/db/migrations/${ts}-${kebab}.js`,
  `'use strict';
const { enableTenantRls, addUpdatedAtTrigger } = require('../migrationHelpers');
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      await q(\`CREATE TABLE ${config.table} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id),
        ${config.fields.map((f) => `${f.col} ${f.sql}`).join(',\n        ')},
        created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()${config.soft ? ', deleted_at timestamptz' : ''},
        UNIQUE (organization_id, id))\`);
      await addUpdatedAtTrigger(qi, '${config.table}', tx);
      await enableTenantRls(qi, '${config.table}', tx);
    });
  },
  async down(qi) { await qi.sequelize.query('DROP TABLE IF EXISTS ${config.table} CASCADE'); },
};
`,
);
w(
  `app/db/models/${kebab}.model.js`,
  `const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) => defineTenant(sequelize, '${model}', '${config.table}', { ${config.fields.map((f) => `${camel(f.col)}: T.${f.type}`).join(', ')}, createdBy: T.UUID }, { soft: ${config.soft} });
`,
);
w(
  `app/routes_controller/${config.route}/lib/validation.js`,
  `const { z } = require('zod');
const create = z.object({ ${config.fields.map((f) => `${camel(f.col)}: ${f.zod}${f.required ? '' : '.optional()'}`).join(', ')} }).strict();
module.exports = { id: z.object({ id: z.string().uuid() }), create, update: create.partial().strict().refine((o) => Object.keys(o).length > 0, 'Nothing to update') };
`,
);
w(
  `app/routes_controller/${config.route}/lib/service.js`,
  `const { ${model} } = require('../../../db/models');
const { notFound } = require('../../../../utils/lib/errors');
const { page, like, audit } = require('../../../helpers/tenantSql');
const { Op } = require('sequelize');
const t = (ctx) => ({ transaction: ctx.transaction });

async function list(ctx, q) {
  const { limit, off, page: p } = page(q); const l = like(q.q);
  const { rows, count } = await ${model}.findAndCountAll({ where: { organizationId: ctx.organizationId, ...(l ? { name: { [Op.iLike]: l } } : {}) }, order: [['created_at', 'DESC']], limit, offset: off, ...t(ctx) });
  return { rows, meta: { page: p, limit, total: count } };
}
async function get(ctx, id) { const r = await ${model}.findOne({ where: { id, organizationId: ctx.organizationId }, ...t(ctx) }); if (!r) throw notFound('Not found'); return r; }
async function create(ctx, d) { const r = await ${model}.create({ ...d, organizationId: ctx.organizationId, createdBy: ctx.userId }, t(ctx)); await audit(ctx, 'create', '${config.route}', r.id, null, d); return r; }
async function update(ctx, id, d) { const r = await get(ctx, id); await r.update(d, t(ctx)); await audit(ctx, 'update', '${config.route}', id, null, d); return r; }
async function remove(ctx, id) { const r = await get(ctx, id); await r.destroy(t(ctx)); await audit(ctx, 'delete', '${config.route}', id); return { deleted: true }; }
module.exports = { list, get, create, update, remove };
`,
);
w(
  `app/routes_controller/${config.route}/lib/controller.js`,
  `const { handle } = require('../../../helpers/handle');
const svc = require('./service');
module.exports = {
  list: handle((req, ctx) => svc.list(ctx, req.query)),
  get: handle((req, ctx) => svc.get(ctx, req.params.id)),
  create: handle((req, ctx) => svc.create(ctx, req.body), 201),
  update: handle((req, ctx) => svc.update(ctx, req.params.id, req.body)),
  remove: handle((req, ctx) => svc.remove(ctx, req.params.id)),
};
`,
);
w(
  `app/routes_controller/${config.route}/index.js`,
  `const router = require('express').Router();
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const v = require('./lib/validation');
const c = require('./lib/controller');

// Remember to register '${config.permission}' in IMPLEMENTED_MODULES (packages/shared/src/permissions.js) and run scripts/syncCatalogue.js.
router.use('/${config.route}s', authenticate, tenantContext);
router.get('/${config.route}s', requirePermission('${config.permission}.view'), c.list);
router.get('/${config.route}s/:id', validate(v.id, 'params'), requirePermission('${config.permission}.view'), c.get);
router.post('/${config.route}s', validate(v.create), requirePermission('${config.permission}.add'), c.create);
router.patch('/${config.route}s/:id', validate(v.id, 'params'), validate(v.update), requirePermission('${config.permission}.edit'), c.update);
router.delete('/${config.route}s/:id', validate(v.id, 'params'), requirePermission('${config.permission}.delete'), c.remove);
module.exports = router;
`,
);
