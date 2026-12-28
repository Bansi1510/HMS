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
