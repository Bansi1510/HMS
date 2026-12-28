# Hostel Management SaaS ERP

Multi-tenant hostel management platform (web + mobile + API).

**Status:** Phase 0 (architecture & planning) — no application code yet.

| Doc | Purpose |
|---|---|
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | Scope, stack, decisions, open questions |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System, tenancy, payments, deployment |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | ERD plan, table inventory, constraints |
| [RBAC_DESIGN.md](RBAC_DESIGN.md) | Group → Module → Right → Role → User |
| [SECURITY.md](SECURITY.md) | Threat model and controls |
| [DEVELOPMENT_PHASES.md](DEVELOPMENT_PHASES.md) | Roadmap and progress checklist |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | API conventions (Swagger generated later) |
| [CHANGELOG.md](CHANGELOG.md) | Change history |

Secrets live only in untracked `.env` files. Never commit them.
