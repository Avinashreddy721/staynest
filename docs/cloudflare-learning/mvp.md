# StayNest MVP — learning notes

**Status: local MVP complete (frontend + domain APIs + auth). No R2/KV. Not deployed by the coding agent.**

## Architecture

```mermaid
flowchart LR
  Browser[React SPA] -->|same-origin cookies| Worker[Hono Worker]
  Worker --> Auth[Auth + CSRF + RBAC]
  Auth --> Services
  Services --> Repos[Repositories]
  Repos --> D1[(Cloudflare D1)]
```

The React app never opens D1. All data and authorization go through `/api/*`.

## D1 migrations (local)

| File | Purpose | Local | Remote |
| --- | --- | --- | --- |
| `0001` | Orgs, users, memberships, properties, rooms, beds | Applied | Applied earlier |
| `0002` | Auth, applications, profiles, stays | Applied | Manual |
| `0003` | Password reset + file metadata table | Applied | Manual |
| `0004` | D1 rate limits + org contact + food_included | Applied | Manual |

`0004` replaces the earlier KV-oriented rate limiter. Counters live in `auth_rate_limits` with hashed identities. Suitable for low traffic only.

## Staff permission policy

| Action | owner | admin | staff | resident |
| --- | --- | --- | --- | --- |
| Update organization settings | yes | yes | no | no |
| Manage properties / rooms / beds | yes | yes | yes | no |
| List applications | yes | yes | yes | own only |
| Approve / reject applications | yes | yes | no | no |
| Manage residents / stays | yes | yes | yes | own only |
| Admin dashboard | yes | yes | yes | no |
| Resident dashboard | — | — | — | yes |

Frontend hides actions for clarity. Backend always re-checks membership and role from D1.

## First-owner bootstrap

1. Set `BOOTSTRAP_SECRET` in `.dev.vars` (local) or `wrangler secret put BOOTSTRAP_SECRET` (remote).
2. Ensure no organization exists yet.
3. Call `POST /api/bootstrap/first-owner` or use the `/setup` page (development).
4. Remove or rotate the secret after success.

Fails with 404 when the secret is unset, 403 when wrong, 409 when an organization already exists.

## Local email

`APP_ENV=development|test` uses an in-memory outbox.

- UI: “Load local token” on verify-email
- API: `GET /api/dev/email-outbox` (404 in production)

Production must configure a real email provider before public registration and password reset.

## Rate limiting without KV

Auth endpoints use D1 UPSERT counters. No `CACHE` binding is required. Revisit before high traffic.

## Manual remote steps (you run these)

```powershell
npx wrangler d1 migrations apply staynest-db --remote
npx wrangler secret put BOOTSTRAP_SECRET
# then set APP_ENV=production and ALLOWED_ORIGINS for your domain
npm run build
npx wrangler deploy
```

Do not put remote migrate into the default build pipeline until you intend every deploy to apply SQL.
