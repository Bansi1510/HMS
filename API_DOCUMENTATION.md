# API Documentation (conventions)
Base: `/api/v1`. OpenAPI served at `/api/docs` (generated from route annotations, from Phase 3 on).

## Response envelope
Success: `{ "success": true, "data": ..., "meta": { "page", "limit", "total" } }`
Error: `{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] }, "requestId": "..." }`

## Status codes
200/201/204 success; 400 validation; 401 unauthenticated; 403 forbidden / inactive org / plan limit; 404 not found (also for cross-tenant ids — never 403, to avoid leaking existence); 409 conflict; 422 business-rule violation; 429 rate limited; 500 generic (no internals).

## Conventions
- Auth: `Authorization: Bearer <access JWT>`; active org is inside the token, never in body/query.
- Pagination: `?page=1&limit=20&sort=-created_at&q=`; max limit 100.
- Idempotency: payment/webhook-affecting POSTs accept `Idempotency-Key`.
- Route groups: `/auth`, `/platform/*` (super admin realm), `/rbac`, `/org`, `/hostels`, `/students`, `/allocations`, `/finance`, `/attendance`, `/leaves`, `/mess`, `/visitors`, `/staff`, `/complaints`, `/inventory`, `/notifications`, `/reports`, `/files`, `/webhooks/razorpay`.

## Billing endpoints (Phase 7)
Tenant (`/subscription`, requires token; allowed even when expired): `GET /plans`, `GET /` (status, usage, open invoices), `GET /organization`, `GET /history`, `POST /checkout {planCode, billingCycle}`, `POST /cancel`, `POST /resume`, `POST /downgrade/clear`, `GET /invoices[/:id]`, `GET /payments[/:id]`, `POST /invoices/:id/pay/razorpay`, `POST /invoices/:id/pay/manual {reference, amount, paidOn, proofFileId?, note?}`, `POST /proof/signature`, `POST /proof`, `GET /manual-requests`.
Public: `POST /webhooks/razorpay` (header `X-Razorpay-Signature`, `X-Razorpay-Event-Id`).
Platform (`/platform`, Super Admin realm; `support` is read-only): `GET|POST /plans`, `PATCH /plans/:id`, `PUT /plans/:id/features`, `GET /subscriptions`, `GET /organizations/:id/billing`, `POST /organizations/:id/subscription/extend`, `GET /invoices|/payments`, `GET /transactions|/webhook-events` (super admin), `GET /manual-payments`, `GET /manual-payments/:id/proof`, `POST /manual-payments/:id/approve|reject`, `POST /billing/run-lifecycle|reconcile`.
Note: validation failures are 400; business-rule violations (plan limits exceeded on downgrade, wrong amount, invoice not payable) are 422.

## Infrastructure endpoints (Phase 8)
All under the tenant token; list endpoints return `{rows, meta}` and accept `page`, `limit`, `q` plus filters (`hostelId`, `buildingId`, `floorId`, `roomTypeId`, `roomId`, `status`).
`/hostels` (GET, POST, GET `/overview`, GET|PATCH|DELETE `/:id`, PUT `/:id/facilities`) · `/buildings` · `/floors` · `/rooms` (+ POST `/bulk {floorId, roomTypeId, prefix?, from, to, pad?}`, GET `/:id` with beds, PUT `/:id/facilities`) · `/beds` (PATCH `status` only `available|maintenance`) · `/room-types` · `/facilities`.
Permissions are `module.action` (e.g. `room.add`); a right held for a single hostel applies only to that hostel's data. Errors: 404 unknown/foreign id, 403 other hostel / plan limit (`PLAN_LIMIT_REACHED`), 409 duplicate code/number, 422 rule violation (capacity, children exist, bed in use).

## Student endpoints (Phase 9)
`/students` (GET list `?q&status&hostelId&gender`, POST, GET|PATCH|DELETE `/:id`, POST `/:id/status {status, reason}`, GET|POST `/:id/guardians`, PATCH|DELETE `/:id/guardians/:linkId`) · `/guardians` (CRUD) · `/admissions` (CRUD-ish + POST `/:id/approve|reject|cancel|admit`) · `/student-documents` (GET, POST `/signature {studentId}`, POST `{studentId, docType, upload}`, POST `/:id/verify|reject`, GET `/:id/url`, DELETE).
Permissions: `student.*`, `student_admission.{view,add,edit,approve,reject,cancel}` (admit needs `student.add`), `guardian.*`, `student_document.{view,add,delete,verify_documents}`. Errors as in Phase 8; 409 duplicate mobile / file, 422 workflow-state violations.

## Allocation & deposit endpoints (Phase 10)
`GET /allocations`, `GET /allocations/transfers`, `GET /allocations/:id`, `POST /allocations` (studentId, bedId, startDate?, rent?), `PATCH /allocations/:id` (rent, note), `POST /allocations/:id/check-in`, `/cancel` (reason), `/vacate` (reason, checkOutDate?; returns `depositHeld`), `/transfer` (bedId, reason).
`GET /deposits`, `GET /deposits/:id` (balance + ledger), `POST /deposits` (collect), `POST /deposits/:id/refund`, `POST /deposits/:id/forfeit` (reason). Rights: `allocation.*`, `deposit.*`; hostel-scoped roles only see/act on their hostels. Errors: 409 student already has a bed, 422 rule violation, 404 cross-tenant.
