# Development Phases

Legend: [ ] pending, [~] in progress, [x] done & verified.

- [x] **Phase 0** — Analysis & architecture
- [x] Phase 1 — Monorepo, tooling (eslint, prettier, jest/vitest, husky, env handling)
- [x] Phase 2 — Neon + Sequelize foundation, DB roles, base migrations, migration runner
- [x] Phase 3 — Tenancy & security: tenant context, RLS helper, middleware, error/response, rate limits, audit infra; cross-tenant test harness
- [x] Phase 4 — OTP auth, sessions, devices, login history
- [x] Phase 5 — Dynamic RBAC + registry + dynamic sidebar
- [x] Phase 6 — Organizations, branches, members, menu order, web shell, Super Admin realm (platform_admins, hms_platform role, audited suspend/activate, platform console UI)
- [x] Phase 7 — Plans, subscriptions, Razorpay + manual payments, invoices, expiry jobs, plan gating & limits, Cloudinary proof upload, Super Admin billing console
- [x] Phase 8 — Hostels, buildings, floors, room types, rooms, beds, facilities (hostel-scoped RBAC, plan limits, bulk room creation)
- [x] Phase 9 — Students, guardians, documents (Cloudinary), admission workflow (hostel-scoped, plan-limited, audited)
- [x] Phase 10 — Allocation, transfer, check-in/out, vacate, deposits
- [x] Phase 11 — Fees, invoices, payments, allocations, refunds, fines, expenses, ledger, receipts
- [x] Phase 12 — Attendance & leave
- [x] Phase 13 — Mess & visitors (mess plans, weekly menu, subscriptions, meal attendance, visitor register; mess expenses, mess feedback and security incidents are catalogued but not built yet)
- [x] Phase 14 — Staff & payroll (staff, shifts, staff attendance, monthly salary slips with approve/pay/reverse; salary payouts are not yet posted to the expense ledger)
- [x] Phase 15 — Complaints & maintenance (complaint tickets with timeline and status flow, maintenance work orders with approval and actual cost; no attachments yet, maintenance costs are not posted to the expense ledger)
- [x] Phase 16 — Inventory & assets (items with an append-only stock ledger, vendors, purchase orders with receiving, assets with history; purchase costs are not posted to the expense ledger, no transfers between hostels)
- [ ] Phase 17 — Notifications & announcements
- [ ] Phase 18 — Reports & dashboards
- [ ] Phase 19 — React Native app
- [ ] Phase 20 — Security audit & full test pass
- [ ] Phase 21 — Deployment & final docs

Web UI for each module ships with its phase (not deferred), as the spec forbids dummy screens. Each phase ends with the report format from the master instructions.
