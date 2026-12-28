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
