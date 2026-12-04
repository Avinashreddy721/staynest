# Phase 3 — Authentication and onboarding (learning notes)

**Status: schema on local D1 + Batch 3 auth APIs implemented. Frontend screens and admin approval APIs are next.**

Phase 3 covers how people sign up, verify email, log in, and become residents. The database and authentication Worker APIs are ready locally.

Read with:

- `docs/architecture/authentication-design.md`
- `docs/architecture/database-design.md`
- `migrations/0002_authentication_and_resident_onboarding.sql`
- `migrations/0003_password_reset_and_organization_files.sql`

## What you can call now

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | User + credentials + pending application |
| POST | `/api/auth/verify-email` | Sets `email_verified_at` |
| POST | `/api/auth/resend-verification` | Generic response |
| POST | `/api/auth/login` | Session + CSRF cookies |
| POST | `/api/auth/logout` | Revokes session |
| GET | `/api/auth/me` | User + memberships from D1 |
| POST | `/api/auth/change-password` | Revokes other sessions |
| POST | `/api/auth/forgot-password` | Generic response |
| POST | `/api/auth/reset-password` | Single-use token; revokes sessions |

All state-changing calls need an allowed `Origin`. Cookie-authenticated POSTs also need `X-CSRF-Token`.

## Simple workflow picture

```mermaid
flowchart TD
  A[Visitor registers] --> B[users + credentials]
  B --> C[pending resident_applications]
  C --> D[verification token hash in D1]
  D --> E[Verify email]
  E --> F[email_verified_at set]
  F --> G[Still pending until admin approval]
  G --> H[Batch 4: approve + membership + profile]
  H --> I[Later: stays assignment]
```

## Passwords and tokens

- Passwords: PBKDF2-SHA-256 (`pbkdf2-sha256-v1`), random salt, 100_000 iterations.
- Session / email / reset secrets: random bytes, store SHA-256 hex only.
- Never put passwords, password hashes, or raw tokens in logs or normal JSON responses.

## Local email outbox

In `APP_ENV=development` or `test`, emails go to an in-memory outbox used by automated tests. Production fails closed until you configure a real provider.

## Rate limits

| Binding | Behavior |
| --- | --- |
| `CACHE` KV present | Best-effort KV counters |
| Missing in development/test | In-memory counters (non-production) |
| Missing in production | 503 on rate-limited auth routes |

KV is eventually consistent. Do not treat it as a hard atomic quota.

## Local testing

```powershell
npm run db:migrate:local
npm test
npm run typecheck
npm run build
npm run dev
```

Seed at least one organization before calling register from a client. Tests seed their own fixture.

Useful OpenAPI UI: `/api/docs`.

## What Batch 3 does not do

- Frontend login/register pages
- Admin approval / resident CRUD
- Remote migration apply
- Creating KV / R2 / email resources
- Deploy

## Next

1. Batch 4: organizations, properties, rooms, beds, applications, stays APIs
2. Batch 5: frontend auth and dashboards
3. You create `CACHE` KV, email provider, and apply remote migrations when ready
