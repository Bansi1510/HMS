# Security

## Threats → controls
| Threat | Controls |
|---|---|
| Cross-tenant data access | tenant context from token, scoped repositories, composite FKs, FORCE RLS, non-owner DB role, explicit cross-tenant tests, 404 on foreign ids |
| OTP brute force / SMS pumping | HMAC-hashed OTP, 5 attempts, expiry, cooldown, per-mobile/IP/device limits in Redis, daily SMS caps, optional CAPTCHA after repeated sends |
| Token theft | 15-min JWT, hashed rotating refresh tokens with reuse detection, per-device sessions, revoke-all, mobile secure storage (Keychain/Keystore), web refresh token in httpOnly SameSite cookie |
| Privilege escalation | default deny, code policy registry, grant-only-what-you-hold, protected roles, separate Super Admin realm |
| Injection | Sequelize parameterization, no raw string SQL, zod validation, output encoding, strict JSON body limits |
| XSS/CSRF/clickjacking | Helmet + CSP, cookie SameSite + CSRF token for cookie flows, no `dangerouslySetInnerHTML` |
| CORS abuse | explicit origin allow-list from env |
| Payment fraud | server-priced orders, webhook HMAC on raw body, event-id idempotency, amount/currency match check, manual approvals audited |
| File leaks | private/authenticated Cloudinary assets, signed short-lived URLs, permission + tenant check, MIME/size checks, no public IDs in responses |
| Secret leakage | `.env` ignored, `.env.example` placeholders, log redaction, secret scanning in CI |
| PII exposure | masking in logs/UI, column encryption for ID numbers, audited access to sensitive docs, retention policy |
| Abuse/DoS | global + per-route rate limits, body size limits, pagination caps, query timeouts |
| Supply chain | minimal deps, lockfile, `npm audit` in CI |

## Credentials handling
DB credentials were shared in plain chat → rotate. Use two DB roles (migration owner; runtime `hms_app`). Secrets via env/secret manager only.

## Backup & recovery
Neon PITR + scheduled logical dumps to private storage; quarterly restore drill documented in Phase 21.

## Known gaps (tracked for Phase 20)
- Web stores access/refresh tokens in `localStorage` (simple, XSS-exposed). Planned hardening: httpOnly SameSite refresh cookie + CSRF token. Mobile uses secure storage.
- `devOtp` is returned by `/auth/otp/request` only when `NODE_ENV=development` and `SMS_PROVIDER=console`; never in test/production.
- Test suite runs against the live Neon DB with committed fixtures cleaned via the owner role. Move to a dedicated Neon branch before real data exists.

## Super Admin realm
- Separate identity table, JWT secret + audience, sessions, and DB role (`hms_platform`: BYPASSRLS but SELECT-only on tenant tables; may UPDATE only `organizations.status`). Tenant tokens fail on `/platform/*` and vice-versa (tested).
- `hms_app` has no privileges on `platform_*` tables (tested).
- No public sign-up: admins are created by an operator with `node scripts/createPlatformAdmin.js`.
- Every view of a tenant and every suspend/activate is written to the append-only `platform_audit_logs` (suspend/activate require a reason). Tenant detail exposes aggregates only, never student/finance data.

## Billing (Phase 7)
- **A tenant can never mark money as paid.** `hms_app` has no UPDATE on invoices/payments status columns, RLS only lets it INSERT rows in their initial state (`issued`, `created`, `pending_verification`, `trialing`) and ledger/history rows of its own kind. Verified by tests that attempt each forgery.
- **Settlement happens only on `hms_platform`**: signed Razorpay webhook or Super Admin manual approval.
- **Webhook**: HMAC-SHA256 over the raw body, constant-time compare, replay-safe (`webhook_events` unique key + idempotent `applyPaidInvoice`), amount and currency checked against OUR invoice, failures return 5xx so Razorpay retries.
- **Amounts** come from the invoice row, never the client; money is NUMERIC in Postgres and `decimal.js` in Node.
- **Manual payments**: reference is globally unique (case-insensitive), the amount must equal the invoice total, proof is optional only while uploads are unconfigured.
- **Files**: uploads are signed server-side for the tenant's own folder, stored as `authenticated`, registration verifies Cloudinary's signature and folder ownership; viewing needs a Super Admin and issues a 5-minute link that is audited.
- **Known gaps**: Razorpay/Cloudinary integrations are verified with mocks and signature vectors only — no live-gateway test has been run; seed prices/tax are placeholders.

## Student data (Phase 9)
- Student, guardian and document access is hostel-scoped and enforced in the service layer per record; unassigned records need organization-wide rights.
- Identity documents are stored as Cloudinary `authenticated` assets inside a per-tenant folder, reachable only through 5-minute signed links; each link issuance is written to the audit log. No Aadhaar/ID numbers are stored in the database — only the document file.
- Phone numbers are never logged; audit diffs for guardians record the name only.
- Known gaps: no virus scanning of uploads; the live Cloudinary flow has not been exercised (tested with signature vectors and mocks).

## Phase 10 — allocation & deposits
Double-booking is prevented at three layers: row locks in the service, partial unique indexes, and a DB trigger. Deposit ledger is append-only (trigger + revoked privileges); refunds lock the account row and are bounded by the decimal ledger sum, so concurrent refunds cannot overdraw. Transfers lock both beds in sorted order (no deadlocks). All actions are hostel-scope checked and audited.

## Platform admin password login
Password comes from an env var when set (never argv/history), stored only as a salted scrypt hash, verified in constant time (dummy hash for unknown numbers), rate-limited, locked after 5 failures. `super_admin` already has every platform right; there is deliberately no bypass of tenant RBAC.

## Support sessions (Super Admin enters an organization)
Only `super_admin` (not `support`), only for an active organization with an active owner, and only with a recorded reason. The token is a normal tenant token for that one organization (so row-level security still confines it to that tenant), lasts 2 hours, cannot be refreshed, and the session row records the admin. Both audit trails capture the admin identity. Suspending an organization or the owner, or revoking the session, ends access immediately because every request re-checks the session and organization.
