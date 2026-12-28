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
- Phase 6 (part 2): Super Admin realm — `platform_admins` + sessions + append-only `platform_audit_logs`, separate JWT audience/secret, separate `hms_platform` DB role (BYPASSRLS, read-mostly; writes only platform tables + `organizations.status`), OTP login without account enumeration, refresh rotation/reuse detection, dashboard, org list/detail (aggregates only, masked owner mobile), suspend/activate with mandatory reason (tenant blocked instantly), `super_admin` vs read-only `support` roles, `scripts/createPlatformAdmin.js`, `/platform` web console.
- Phase 7: subscriptions & payments.
  - Schema (migrations 07–08): `plans`, `plan_features` (flags + limits; NULL = unlimited), `organization_subscriptions`, immutable `subscription_history`, `subscription_invoices` (final once issued; only issued→paid/void), `subscription_payments`, `manual_payment_requests`, immutable `payment_transactions`, `webhook_events` (unique `(provider,event_id)`), `number_sequences` + `next_sequence()`, `file_assets`. Seeded placeholder plans Starter / Standard (14-day trial) / Premium, 18% GST (exclusive).
  - Tenants can request but never settle money: column-level grants + INSERT-only RLS (status must be `trialing`/`issued`/`created`/`pending_verification`; ledger and history rows restricted to what the tenant's own action creates). Activation runs only on the `hms_platform` connection.
  - Razorpay: server-side order from the invoice total; signed webhook (HMAC-SHA256 over raw body) is the source of truth; idempotent; amount/currency mismatch flagged, never activated; reconciliation for missed webhooks.
  - Manual payments: reference + proof, globally unique reference, Super Admin approve/reject (reason required to reject), audited; proof viewed via 5-minute signed Cloudinary link.
  - Lifecycle: trialing → active → past_due (7-day grace, read-only) → expired / cancelled; status is computed at request time so enforcement never waits for cron; `scripts/runBilling.js` + `/platform/billing/run-lifecycle` run renewals, grace and reconciliation.
  - Checkout kinds: new, renewal (extends from period end), upgrade (pro-rata credit), downgrade (scheduled for period end, blocked if usage exceeds target limits).
  - Plan gating: limits (`max_branches`, `max_users`, …) enforced under a subscription row lock; `group.<code>` flags cut RBAC permissions to the plan; cache keyed by plan version.
  - Cloudinary: server-signed direct upload into the tenant's own folder, upload-result signature verified, authenticated delivery only.
  - Web: Subscription (plan & usage, plans, checkout, Razorpay window, manual form with proof, invoices with print, payments, history, 402 redirect); Platform → Billing (manual payment review, subscriptions + extend, plans, payments, invoices, operations) and dashboard revenue/subscription widgets.
  - Tests: 105 API tests (48 new billing tests) pass, web type-check + build + 4 tests pass.
