const router = require('express').Router();
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { withTenant } = require('../../db/tenant');
const { getPermissions } = require('../../helpers/permissionService');
const cat = require('./rbac.catalogue.service');
const roles = require('./rbac.roles.service');

const uuid = z.string().uuid();
const code = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,59}$/, 'lowercase letters, digits, underscore');
const text = (n) => z.string().trim().min(1).max(n);
const S = {
  group: z
    .object({
      code,
      name: text(120),
      icon: z.string().max(60).optional(),
      description: z.string().max(500).optional(),
      sortOrder: z.number().int().optional(),
    })
    .strict(),
  groupPatch: z
    .object({
      name: text(120),
      icon: z.string().max(60),
      description: z.string().max(500),
      sortOrder: z.number().int(),
      isActive: z.boolean(),
    })
    .partial()
    .strict(),
  module: z
    .object({
      groupId: uuid,
      code,
      name: text(120),
      routePath: z.string().max(200).regex(/^\//).optional(),
      icon: z.string().max(60).optional(),
      description: z.string().max(500).optional(),
      sortOrder: z.number().int().optional(),
    })
    .strict(),
  modulePatch: z
    .object({
      groupId: uuid,
      name: text(120),
      routePath: z.string().max(200).regex(/^\//),
      icon: z.string().max(60),
      description: z.string().max(500),
      sortOrder: z.number().int(),
      isActive: z.boolean(),
    })
    .partial()
    .strict(),
  right: z
    .object({
      moduleId: uuid,
      action: code,
      name: text(120),
      sortOrder: z.number().int().optional(),
    })
    .strict(),
  rightPatch: z
    .object({ name: text(120), sortOrder: z.number().int(), isActive: z.boolean() })
    .partial()
    .strict(),
  order: z.object({ ids: z.array(uuid).min(1).max(500) }).strict(),
  role: z.object({ name: text(120), description: z.string().max(500).optional() }).strict(),
  rolePatch: z
    .object({ name: text(120), description: z.string().max(500) })
    .partial()
    .strict(),
  rolePerms: z.object({ rightIds: z.array(uuid).max(1000) }).strict(),
  clone: z.object({ name: text(120) }).strict(),
  assign: z
    .object({
      roleId: uuid,
      hostelId: uuid.nullable().optional(),
      endsAt: z.coerce.date().nullable().optional(),
    })
    .strict(),
  id: z.object({ id: uuid }),
};

router.use(authenticate, tenantContext);
const tx = (req, fn) => withTenant(req.tenant, fn);
const send = (res, data, status = 200) => res.status(status).json({ success: true, data });
const h = (fn) =>
  asyncHandler(async (req, res) => {
    const { data, status } = await tx(req, async (ctx) => {
      const out = await fn(req, ctx);
      return out && out.__status
        ? { data: out.data, status: out.__status }
        : { data: out, status: 200 };
    });
    send(res, data, status);
  });
const created = (data) => ({ __status: 201, data });

// ----- current user's menu + permissions -----
router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const out = await tx(req, async (ctx) => {
      const perms = await getPermissions(req.tenant, ctx);
      return {
        isOwner: perms.isOwner,
        permissions: [...perms.anyKeys()].sort(),
        hostelScoped: Object.fromEntries([...perms.byHostel].map(([k, v]) => [k, [...v]])),
        menu: await roles.buildMenu(ctx, perms),
      };
    });
    send(res, out);
  }),
);

// ----- Menu Order (per-organization label/icon/order/visibility) -----
const menuItem = z
  .object({
    nodeType: z.enum(['group', 'module']),
    nodeId: uuid,
    label: text(120).optional(),
    icon: z.string().max(60).optional(),
    sortOrder: z.number().int().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();
router.get(
  '/menu-order',
  requirePermission('menu_order.view'),
  h((req, ctx) => roles.menuOrderTree(ctx)),
);
router.put(
  '/menu-order',
  validate(z.object({ items: z.array(menuItem).min(1).max(500) }).strict()),
  requirePermission('menu_order.edit'),
  h((req, ctx) => roles.saveMenuOrder(ctx, req.body.items)),
);

// ----- catalogue: groups / modules / rights -----
const entity = (kind, path, create, patchSchema, createSchema, modCode) => {
  router.post(
    `/${path}`,
    validate(createSchema),
    requirePermission(`${modCode}.add`),
    h(async (req, ctx) => created(await cat[create](ctx, req.body))),
  );
  router.patch(
    `/${path}/:id`,
    validate(S.id, 'params'),
    validate(patchSchema),
    requirePermission(`${modCode}.edit`),
    h(async (req, ctx) => {
      const r = await cat.update(ctx, kind, req.params.id, req.body);
      await roles.bumpOrg(ctx);
      return r;
    }),
  );
  router.delete(
    `/${path}/:id`,
    validate(S.id, 'params'),
    requirePermission(`${modCode}.delete`),
    h(async (req, ctx) => {
      const r = await cat.deactivate(ctx, kind, req.params.id);
      await roles.bumpOrg(ctx);
      return r;
    }),
  );
  router.put(
    `/${path}-order`,
    validate(S.order),
    requirePermission(`${modCode}.edit`),
    h((req, ctx) => cat.reorder(ctx, kind, req.body.ids)),
  );
};
router.get(
  '/catalogue',
  requirePermission('role.view'),
  h((req, ctx) => cat.tree(ctx, { includeInactive: req.query.includeInactive === 'true' })),
);
entity('group', 'groups', 'createGroup', S.groupPatch, S.group, 'permission_group');
entity('module', 'modules', 'createModule', S.modulePatch, S.module, 'permission_module');
entity('right', 'rights', 'createRight', S.rightPatch, S.right, 'permission_right');

// ----- roles -----
router.get(
  '/roles',
  requirePermission('role.view'),
  h((req, ctx) => roles.listRoles(ctx, { includeInactive: req.query.includeInactive === 'true' })),
);
router.get(
  '/roles/:id',
  validate(S.id, 'params'),
  requirePermission('role.view'),
  h((req, ctx) => roles.roleDetail(ctx, req.params.id)),
);
router.post(
  '/roles',
  validate(S.role),
  requirePermission('role.add'),
  h(async (req, ctx) => created(await roles.createRole(ctx, req.body))),
);
router.patch(
  '/roles/:id',
  validate(S.id, 'params'),
  validate(S.rolePatch),
  requirePermission('role.edit'),
  h((req, ctx) => roles.updateRole(ctx, req.params.id, req.body)),
);
router.put(
  '/roles/:id/permissions',
  validate(S.id, 'params'),
  validate(S.rolePerms),
  requirePermission('role.assign_permission'),
  h((req, ctx) => roles.setRolePermissions(ctx, req.permissions, req.params.id, req.body.rightIds)),
);
router.post(
  '/roles/:id/clone',
  validate(S.id, 'params'),
  validate(S.clone),
  requirePermission('role.add'),
  h(async (req, ctx) =>
    created(await roles.cloneRole(ctx, req.permissions, req.params.id, req.body.name)),
  ),
);
router.post(
  '/roles/:id/activate',
  validate(S.id, 'params'),
  requirePermission('role.edit'),
  h((req, ctx) => roles.setActive(ctx, req.params.id, true)),
);
router.post(
  '/roles/:id/deactivate',
  validate(S.id, 'params'),
  requirePermission('role.edit'),
  h((req, ctx) => roles.setActive(ctx, req.params.id, false)),
);
router.delete(
  '/roles/:id',
  validate(S.id, 'params'),
  requirePermission('role.delete'),
  h((req, ctx) => roles.deleteRole(ctx, req.params.id)),
);

// ----- user ↔ role assignment -----
router.get(
  '/members/:id/roles',
  validate(S.id, 'params'),
  requirePermission('user_role.view'),
  h((req, ctx) => roles.memberRoles(ctx, req.params.id, { history: req.query.history === 'true' })),
);
router.post(
  '/members/:id/roles',
  validate(S.id, 'params'),
  validate(S.assign),
  requirePermission('user_role.add'),
  h(async (req, ctx) =>
    created(
      await roles.assignRole(ctx, req.permissions, { membershipId: req.params.id, ...req.body }),
    ),
  ),
);
router.delete(
  '/user-roles/:id',
  validate(S.id, 'params'),
  requirePermission('user_role.delete'),
  h((req, ctx) => roles.revokeUserRole(ctx, req.permissions, req.params.id)),
);
router.get(
  '/audit',
  requirePermission('role.view'),
  h((req, ctx) => roles.rbacAuditLog(ctx)),
);

module.exports = router;
