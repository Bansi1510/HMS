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
