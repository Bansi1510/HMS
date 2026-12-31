# CLAUDE.md — working rules for this repo

- Work one phase at a time (see DEVELOPMENT_PHASES.md). User authorized continuous execution: proceed to the next phase after verifying the current one; still stop for destructive or paid operations.
- Stack is fixed: React+TS+Vite+Tailwind (web), Expo RN+TS (mobile), Node+Express JS (API), Neon Postgres + Sequelize (migrations only, never sync), Cloudinary, Razorpay, FCM, Redis, Swagger.
- Tenancy: shared schema, `organization_id` on every tenant table, never from request body; RLS as second layer; composite FKs `(organization_id, id)`.
- Every tenant query goes through tenant-scoped repositories; RLS context set with `SET LOCAL` inside a transaction (Neon pooler safe).
- Permissions: default deny; `requirePermission("module.right")` must map to a registered code policy.
- Money: NUMERIC in DB, decimal library in Node (never JS floats). Financial rows are immutable; corrections are reversals.
- Controllers thin → services → repositories. Validate all input. No stack traces to clients.
- Never log/commit secrets, OTPs, tokens. `.env.example` has placeholders only.
- A feature is done only when its tests pass. Update docs + CHANGELOG with each change.
- Do not delete data, run destructive DB ops, or use paid services without approval.
- Web data access: Redux Toolkit only, one `slices/<feature>/{thunk,reducer}.ts` + `service/<feature>.service.ts` per feature (see apps/web/src/slices/README.md); components never call the API directly.
- Database: one migration file per table; every permission group has its own idempotent seeder.
