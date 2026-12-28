# Project Overview

## Goal
Commercial multi-tenant SaaS where independent hostel organizations run all operations: infrastructure, admissions, allocation, fees, attendance/leave, mess, visitors, staff/payroll, complaints/maintenance, inventory, communication, reports. Platform owner (Super Admin) sells subscriptions.

## Stack (fixed)
Web: React + TS + Vite + Tailwind. Mobile: Expo/React Native + TS. API: Node + Express (JS), REST `/api/v1`. DB: Neon PostgreSQL + Sequelize (migrations/seeders). Files: Cloudinary. Payments: Razorpay + manual verification. Push: FCM. Cache/queue: Redis. Docs: Swagger/OpenAPI.

## Monorepo layout (proposed, Phase 1)
```
apps/api  apps/web  apps/mobile  packages/shared (zod schemas, constants, permission catalogue)
docs/  .github/workflows
```
npm workspaces (no extra tooling).

## Recommended additions (need your approval — none change the mandated stack)
| Addition | Reason |
|---|---|
| `decimal.js` | Decimal-safe money in Node |
| `zod` (or Joi) for validation, `pino` logging | Validation, structured logs with redaction |
| `BullMQ` on Redis | Background jobs (invoice generation, reminders, expiry sweeps) |
| `jest` + `supertest` (API), `vitest` (web) | Testing |
| `btree_gist`, `pgcrypto` PG extensions | No-overlap allocation constraint, hashing helpers |
| Separate DB roles (owner for migrations, `hms_app` for runtime) | RLS is bypassed by table owners |

## Open questions (blockers marked ★)
1. ★ **SMS/OTP provider** (MSG91, Twilio, Fast2SMS…)? DLT template registration needed in India. Dev mode will log OTP only when `NODE_ENV=development`.
2. ★ **Redis host** (Upstash, Redis Cloud, local Docker for dev)?
3. **Hosting** for API/web (Render, Railway, AWS, VPS)? Affects Phase 21 only.
4. Currency/locale: INR only? Single timezone (Asia/Kolkata) default, stored per org.
5. Can one mobile number be both student and staff (even in different orgs)? Design assumes yes: one `users` row, many memberships.
6. Co-ed hostels: modelled as `hostels.type = boys|girls|coed`; allocation checks student gender vs hostel type. Legal rules are the org's responsibility — confirm no extra rules.
7. Invoicing/GST for subscriptions required? (Affects invoice numbering and tax fields.)
8. Student "login": OTP to student's own mobile, or guardian's? Assumed own mobile, fallback guardian.
9. Data retention / DPDP Act (India) requirements for student data and minors.

## Security note
The Neon connection string was pasted into chat, so treat it as exposed. **Rotate the `neondb_owner` password** in the Neon console before real data goes in. It is not stored in any file here; it goes in `apps/api/.env` (git-ignored) in Phase 2. Also create a separate non-owner runtime role.
