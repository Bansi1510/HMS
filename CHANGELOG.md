# Changelog
## [Unreleased]
### Added
- Phase 0: architecture documentation set.
- Phase 1: npm-workspaces monorepo (api, web, shared), eslint/prettier, jest/vitest.
- Phase 2: Sequelize + migrations, owner/`hms_app` roles, RLS helper functions (`app_org_id`, `app_user_id`), append-only trigger.
- Phase 3: users/organizations/organization_members/audit_logs with RLS; `withTenant`, BaseRepository, tenantContext middleware; cross-tenant tests (all roll back).
- Phase 4: OTP login (HMAC-hashed, cooldown, hourly caps, attempt lock), sessions with refresh rotation + reuse detection, org switching, logout/logout-all, login history.
- Phase 5: dynamic RBAC (groups/modules/rights/roles/user_roles, code-side registry, requirePermission, version-based cache invalidation, escalation + last-owner guards, system role templates, catalogue sync script, RBAC audit).
- Phase 6 (part 1): organization self-registration (owner + system roles + default branch), org profile, branches, members, per-org Menu Order overrides, `role.assign_permission` right; React web shell (Poppins/Velzon-style theme, light/dark, sidebar light/dark/gradient/sizes, theme colors, customizer, dynamic permission-filtered sidebar, module search, org switcher) with Roles & Rights, Assign Rights tree, Permission Catalogue, Menu Order, Users, Branches, Org Profile, Sessions pages.
