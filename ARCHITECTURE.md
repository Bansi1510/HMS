# Architecture

## 1. Components
Web SPA, Expo app → Express API → Neon Postgres. API also talks to Redis (cache, rate limit, BullMQ), Cloudinary, Razorpay, FCM, SMS/Email/WhatsApp providers. A separate worker process (same codebase) runs queues and scheduled jobs.

## 2. API layering
`route → validator → authenticate → tenantContext → requirePermission → controller → service → repository → model`.
Controllers parse/respond only. Services hold rules and transactions. Repositories are the only code touching models, and every tenant repository takes a context `{organizationId, transaction}`; there's no way to call it without one.

## 3. Multi-tenancy
Shared DB, shared schema, `organization_id` on every tenant-owned table.
1. **Identity**: `users` is global (mobile unique). `organization_members` links user↔org with status. A student/staff/guardian record points to a membership where needed.
2. **Tenant context**: the access JWT carries `sub`, `sid` (session id), `oid` (active org) and a `authz_version`. Middleware loads membership + org status + subscription state (Redis-cached, short TTL, invalidated on change) on every request. Suspended/expired org → 403 (read-only during grace period).
3. **Org switching**: `POST /auth/switch-organization {organizationId}` validates membership server-side and issues a new access token + rotates the refresh token. Body org ids are ignored everywhere else.
4. **RLS**: every tenant table has `ENABLE` + `FORCE ROW LEVEL SECURITY` with policy `organization_id = current_setting('app.org_id')::uuid`. Neon pooled endpoint runs PgBouncer in transaction mode, so session `SET` leaks. Rule: **every request touching tenant data runs in a transaction that begins with `SELECT set_config('app.org_id', $1, true)`** (equivalent to `SET LOCAL`). A request-scoped helper `withTenant(orgId, fn)` enforces this; direct model use outside it is blocked by lint rule and a test.
5. **Roles in DB**: migrations run as owner (direct, non-pooled endpoint); runtime connects as `hms_app` (no BYPASSRLS, not owner). Platform/super-admin queries use a distinct `hms_platform` role with explicit policies, plus audit.
6. **Composite FKs**: parents expose `UNIQUE (organization_id, id)`; children reference `(organization_id, parent_id)`, so a row cannot point at another tenant's parent even if app code is buggy.
7. **Super Admin** is a separate realm: `platform_admins` table, separate JWT audience/secret, `/api/v1/platform/*` routes only, every action in `platform_audit_logs`. Super admins reach tenant data only through explicit, audited "support access" endpoints.

## 4. Authentication
OTP (6 digits, CSPRNG) stored as HMAC-SHA256(secret, otp+mobile+purpose); 5-min expiry; max 5 attempts; resend cooldown 30–60 s, max sends per hour per mobile and per IP (Redis). Verified OTP → session row + access JWT (15 min) + opaque refresh token (random 256-bit, stored as SHA-256 hash). Refresh rotation with **reuse detection**: reusing an old refresh token revokes the whole token family. Sessions table holds device info, last-seen, revoke state; login_history records every attempt.

## 5. Authorization
See RBAC_DESIGN.md. Default deny. Permission set is computed per (user, org, hostel scope), cached in Redis keyed by `authz_version`; any role/permission/assignment change bumps the version, which invalidates caches immediately.

## 6. Subscriptions & payments
- `plans` + `plan_features` (feature flags and numeric limits: max hostels, beds, students, staff, storage MB…). A central `PlanGuard` service enforces limits (`assertWithinLimit(org, 'students')`) inside the creating transaction; controllers never hardcode limits.
- State machine: `trialing → active → past_due(grace) → expired`, plus `cancelled` (effective at period end). Daily job transitions states; changes are audited in `subscription_history`.
- **Razorpay**: server creates an order (amount computed server-side from plan, never from client). Client pays; the client callback is only a hint. Truth comes from the **webhook**: verify `X-Razorpay-Signature` HMAC over raw body, store in `webhook_events` with unique `(provider, event_id)` for idempotency, process in a transaction, return 200 fast. A reconcile job polls pending orders.
- **Manual**: org submits reference + proof (file_asset); Super Admin approves/rejects; approval activates in one transaction and writes invoice + history.
- Upgrade/downgrade: prorated credit computed in a service; downgrade blocked if current usage exceeds target limits.

## 7. Student finance (core integrity rules)
- `fee_invoices` + `invoice_items`: once issued, immutable. Corrections = credit note / reversal rows.
- `fee_payments` (money received) and `payment_allocations` (payment ↔ invoice, amount) give many-to-many; sum(allocations) ≤ payment amount; sum(allocations per invoice) ≤ invoice total, enforced in service under `SELECT … FOR UPDATE` on the invoice, plus DB CHECKs where expressible.
- Refunds, waivers and reversals are new rows referencing the original.
- `financial_transactions` is an append-only ledger (debit/credit, account type) written in the same DB transaction; UPDATE/DELETE blocked by trigger.
- Receipts and invoice numbers come from `number_sequences` (row-locked increment per org/hostel/FY/type).
- Invoice status and balance are derived/materialized by service, with a reconciliation test.

## 8. Allocation concurrency
`bed_allocations(bed_id, start_date, end_date, status)` with a Postgres **exclusion constraint** (`btree_gist`): `EXCLUDE USING gist (bed_id WITH =, daterange(start_date, coalesce(end_date,'infinity')) WITH &&) WHERE (status='active')`. Services also `SELECT … FOR UPDATE` the bed row. Student can hold only one active allocation (partial unique index). Gender/hostel-type and bed capacity are validated in the service.

## 9. Files
Browser → API for a signed upload (or API-proxied for small files). Cloudinary assets of sensitive categories (documents, proofs, receipts) are uploaded as `type=authenticated`/private; API checks permission and tenant and returns short-lived signed URLs. `file_assets` stores metadata; `public_id` is prefixed `org/<orgId>/<category>/`. MIME sniffing, size and extension allow-lists per category. Delete = soft-delete row + Cloudinary destroy via job.

## 10. Notifications
`notification_templates` (per-org overrides of platform defaults) → `notifications` (in-app) → channel dispatch jobs (FCM, SMS, WhatsApp, email) with delivery logs and retry/backoff. Users' `device_tokens` stored per session.

## 11. Background jobs (BullMQ)
Subscription expiry sweep, trial reminders, monthly invoice generation, overdue fines, push/SMS dispatch, Cloudinary cleanup, Razorpay reconciliation, report exports. Jobs are idempotent and tenant-context-aware.

## 12. Caching
Redis: permission sets, org/subscription status, rate-limit counters, OTP throttles, dashboard aggregates (short TTL). Never the source of truth.

## 13. Observability & ops
Pino JSON logs with redaction (otp, token, authorization, mobile masked), request IDs, health/readiness endpoints, Sentry-style error tracking (optional), Neon branching for staging, PITR backups + documented restore drill. CI: lint, test, migration check against throwaway Neon branch.

## 14. Frontend
Vite SPA, React Router with permission-aware route guards, TanStack Query for data, react-hook-form + zod, Tailwind design tokens, component library under `apps/web/src/components/ui`. Sidebar built from `/auth/me` menu tree (group → module). Mobile shares API client and zod schemas from `packages/shared`.

## 15. Risks
| Risk | Mitigation |
|---|---|
| RLS silently bypassed (owner role, pooler session leakage) | Non-owner runtime role, FORCE RLS, `set_config(...,true)` in tx, cross-tenant tests in CI |
| Cross-tenant references | Composite FKs |
| Double allocation / double payment | Exclusion constraint, row locks, idempotency keys, unique event ids |
| Money rounding | NUMERIC(14,2) + decimal.js, allocation tests |
| Stale permissions | `authz_version` bump + Redis invalidation |
| Webhook spoofing/replay | Signature check on raw body, event-id uniqueness |
| Neon cold starts / connection limits | Pooled endpoint, small pool size, retry on connect |
| Hot tables (ledger, attendance) growth | Indexes `(organization_id, …)` first; partition attendance/ledger by month later if needed |
| Plan-limit races | Check inside tx with org row lock |
| Scope size (≈150 tables) | Strict phase gating, shared base model/repository generators |
| Minor/PII data compliance | Encrypt sensitive fields (ID numbers) at column level, masking, retention policy, audit of reads of sensitive docs |

## 6a. Subscriptions as built (Phase 7)
- `tenantContext` loads the latest subscription + plan features on every request, computes `effectiveStatus` (no cron dependency) and applies the gate: `trialing/active` full; `past_due` read-only; `expired/cancelled` only `/subscription/*` and `/rbac/me`. Responses: 402 `SUBSCRIPTION_PAST_DUE|EXPIRED`.
- `permissionService` intersects RBAC grants with the plan's allowed groups; the cache key includes plan id + `plans.updated_at`.
- Money-affecting code lives in `modules/billing/{billing.core,payments.platform}.js` and runs through an executor bound to one transaction; tenant requests use `hms_app` (RLS), settlement uses `hms_platform`.
- `scripts/runBilling.js` is the scheduler entry point (lifecycle + Razorpay reconcile); until BullMQ arrives (Phase 18) run it from cron every ~15 min. Correctness does not depend on it.

## API folder layout (College-ERP style)
```
apps/api
├─ server.js                      process entry (starts app/app.js)
├─ config/                        env-driven configuration
├─ utils/lib/                     errors, logger, password, asyncHandler
├─ generate-crud.js               scaffolds a new resource (migration + model + route folder)
├─ scripts/                       operator scripts (bootstrap DB, create Super Admin, sync catalogue, billing run)
├─ tests/                         jest + supertest against the live DB
└─ app/
   ├─ app.js, routes.js           express app and route registry
   ├─ middlewares/                authenticate, tenantContext, requirePermission, validate, errorHandler
   ├─ helpers/                    shared helpers: tenantSql, query, handle, audit/token/permission services, cloudinary, razorpay, sms
   ├─ db/
   │  ├─ config/config.js         sequelize-cli config (owner role, direct endpoint)
   │  ├─ migrations/              one file per table (schema changes only; never sync)
   │  ├─ seeders/                 idempotent seed data: permission catalogue, default plans
   │  ├─ models/                  one Sequelize model file per table + index.js (associations)
   │  └─ repositories/
   └─ routes_controller/<resource>/
      ├─ index.js (or *.routes.js)  routes only
      └─ lib/ validation (zod) · controller (thin) · service (Sequelize data operations)
```
Data access: all modules use Sequelize models only (guarded by `tests/noRawSql.test.js`). Migrations use `queryInterface` through `app/db/migrationHelpers.js`; the few PostgreSQL features with no ORM API (extensions, SQL-bodied functions, RLS policies, grants) are isolated in `app/db/pgFeatures.js`. Several modules still combine multiple resources per folder; splitting them into per-resource folders is ongoing.
