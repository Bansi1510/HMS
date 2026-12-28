# RBAC Design

Hierarchy: **GROUP → MODULE → RIGHT → ROLE → USER**.

## Two layers (important)
The spec lets admins create groups/modules/rights in the DB, but a DB row must never authorize unimplemented code. So:
1. **Code policy registry** (`packages/shared/permissions`): the list of permission keys the backend actually enforces, e.g. `student.view`, `fee.collect_payment`. Each key maps to the route handlers/services using `requirePermission(key)`. Source of truth for what can be enforced.
2. **DB catalogue** (menu/UX + assignment): groups, modules, rights. A `permission_rights` row only becomes grantable if its computed key (`module.code + '.' + right.action`) exists in the registry; otherwise it's stored with `is_enforced=false`, shown as "not implemented", and cannot be assigned to a role. An unknown key checked at runtime = deny.

## Scope of catalogue
- **Platform catalogue** (`organization_id NULL`): system groups/modules/rights seeded by migrations, managed only by Super Admin. Defines what exists.
- **Org level**: orgs can create custom *roles* and re-label/reorder/disable catalogue items for their menu (`organization_id` set), and may add custom groups/modules for display only if they map to registry keys. Orgs can never create platform-scoped permissions (`platform.*` keys are in a reserved namespace excluded from org assignment, validated server-side).

## Tables
- `permission_groups(id, organization_id?, code, name, icon, description, sort_order, is_active, is_system)`
- `permission_modules(id, organization_id?, group_id, code, name, route_path, icon, sort_order, is_active, is_system)`
- `permission_rights(id, organization_id?, module_id, action, name, sort_order, is_active, is_system, is_enforced)` — unique `(module_id, action)`
- `roles(id, organization_id, code, name, description, is_system, is_protected, is_active, cloned_from_role_id)`
- `role_permissions(id, organization_id, role_id, right_id, granted_by, granted_at)` — unique `(role_id, right_id)`
- `user_roles(id, organization_id, membership_id, role_id, hostel_id? (scope), starts_at, ends_at?, assigned_by, revoked_at, revoked_by)`
- `rbac_audit_logs(id, organization_id, actor_id, action, entity, entity_id, before JSONB, after JSONB, created_at)`
All soft-deactivate (`is_active`), no hard delete when referenced.

## Evaluation
`can(user, org, key, hostelId?)`: effective set = union of rights from active, unexpired `user_roles` where `hostel_id IS NULL OR hostel_id = :hostelId`, intersected with enabled group/module/right, intersected with **plan feature flags** of the org's subscription. Default deny. Cached at `rbac:{org}:{membership}` with `authz_version`.

## Protections
- System roles (Organization Owner, Organization Admin, …) are `is_protected`: cannot be deleted; Owner permissions can't be reduced below a minimum; at least one active Owner must always exist (checked in a transaction).
- Privilege escalation guard: a user can only grant rights they hold themselves.
- Cloning copies permissions into a new non-system role.
- Default rights: view, add, edit, delete, export, print, approve, reject, cancel; extras: collect_payment, refund_payment, waive_fine, transfer_student, allocate_bed, vacate_student, verify_documents.
- Every change writes `rbac_audit_logs` and bumps `authz_version`.

## Frontend
`/auth/me` returns menu tree + flat permission keys. Sidebar from tree; `<Can permission="student.add">` hides buttons; route guards by module route. Hiding is UX only; the API enforces.

## Parity with the College ERP model
| College ERP | HMS |
|---|---|
| `module_master` type 1/2/3 (group/module/right) in one table | Three tables `permission_groups/modules/rights` (same hierarchy, stronger constraints) |
| `permission(role, module)` rows | `role_permissions(role, right)` |
| Menu Order screen: level, label, icon, status | `menu_overrides` per organization + `/rbac/menu-order` |
| Menu JSON filtered by user's permissions | `/rbac/me` returns permission-filtered group→module tree |
| Role "Assign permission" accordion | `/admin/roles/:id/rights` tree with cascading checkboxes |
| `isSystemAdmin` role | Protected `Organization Owner` role (`grants_all`) |
| Module/Group CRUD (system admin only) | Platform catalogue synced from code; orgs may add own rows (not enforceable unless implemented) |
