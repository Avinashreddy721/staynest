# StayNest

StayNest is a hostel / PG management MVP. The React frontend and Hono API run as one Cloudflare Worker with Cloudflare D1.

**Local MVP status:** authentication, organization/property/room/bed management, resident applications, stays, admin and resident dashboards. No R2, KV, payments, or OTP. Nothing has been deployed by the coding agent.

## Quick local start (PowerShell)

```powershell
cd C:\Users\avina\OneDrive\Desktop\cloudflare_dev\Staynest
npm install
npm run db:migrate:local
Copy-Item .dev.vars.example .dev.vars
# Edit .dev.vars and set BOOTSTRAP_SECRET to a long random value
npm run typecheck
npm test
npm run build
npm run dev
```

Open `http://localhost:5173`.

### First owner (local)

1. Open `/setup` (development only UI) **or** call `POST /api/bootstrap/first-owner` with the bootstrap secret.
2. Create organization name/slug, owner name/email/password (no hardcoded password).
3. Sign in at `/login`.
4. Remove or rotate `BOOTSTRAP_SECRET` after success.

Bootstrap fails if any organization already exists.

### Resident flow (local)

1. Register at `/register` (pick the public organization).
2. On `/verify-email`, click **Load local token** (or use `GET /api/dev/email-outbox`).
3. Sign in. Owner/admin approves the application under `/admin/applications`.
4. Admin creates property → room → bed, then assigns a stay under `/admin/stays`.
5. Resident sees assignment under `/resident`.

## Frontend routes

| Path | Audience |
| --- | --- |
| `/` | Public landing |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Auth |
| `/setup` | First-owner bootstrap (dev) |
| `/admin/*` | owner / admin / staff |
| `/resident/*` | resident |
| `/applicant` | Signed-in user awaiting membership |

Sessions use HttpOnly cookies. CSRF uses the readable `sn_csrf` cookie and `X-CSRF-Token` header. Tokens are never stored in `localStorage`.

## Backend API groups

- `/api/auth/*` — register, verify, login, logout, me, passwords
- `/api/bootstrap/first-owner` — one-time owner setup
- `/api/organizations/public` — registration listing
- `/api/organizations/:organizationId/*` — org, properties, rooms, beds, applications, residents, stays, dashboards
- `/api/dev/email-outbox` — local email tokens only (`APP_ENV` ≠ production)
- `/api/health`, `/api/db/health`, `/api/docs`

OpenAPI: `/api/openapi.json`. Swagger UI: `/api/docs`.

## D1 migrations

| Migration | Local | Remote |
| --- | --- | --- |
| `0001` | Applied | Applied earlier |
| `0002` | Applied | You apply |
| `0003` | Applied | You apply |
| `0004` | Applied | You apply |

`0004` adds D1 `auth_rate_limits`, organization contact fields, and `properties.food_included`. Rate limiting no longer needs KV.

List / apply **local only**:

```powershell
npm run db:migrations:list:local
npm run db:migrate:local
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local Vite + Worker |
| `npm test` | Vitest (Workers + D1) |
| `npm run typecheck` | TypeScript project references |
| `npm run build` | Client + Worker build |
| `npm run preview` | Local preview of production build |
| `npm run cf-typegen` | Regenerate `worker-configuration.d.ts` |

## Configuration

`wrangler.jsonc`:

- Worker name: `staynest`
- D1 binding: `DB` → `staynest-db` (`7fa78e00-841d-4f8d-a008-3ebb01e2c257`)
- Vars: `APP_ENV`, `ALLOWED_ORIGINS`, `SESSION_TTL_SECONDS`
- No R2 / KV bindings

Secrets (not in git):

- `BOOTSTRAP_SECRET` — required only until first owner exists
- Future email provider credentials — required before production mail

## Production preparation (manual)

1. Apply remote migrations:

```powershell
npx wrangler d1 migrations apply staynest-db --remote
```

2. Set secrets and production vars (`APP_ENV=production`, real `ALLOWED_ORIGINS`).

```powershell
npx wrangler secret put BOOTSTRAP_SECRET
```

3. Build and deploy (you run; not automated here):

```powershell
npm run build
npx wrangler deploy
```

4. Bootstrap the first owner once against the deployed Worker, then delete/rotate `BOOTSTRAP_SECRET`.

5. Configure a real email provider before enabling public registration / password reset in production. Until then, production auth mail fails closed.

### GitHub Workers Builds (optional)

1. Push this project to GitHub yourself.
2. In the Cloudflare dashboard, connect the repo to Workers Builds for `staynest`.
3. Build command: `npm run build`
4. Deploy command: `npx wrangler deploy`
5. **Do not** auto-run remote D1 migrations from CI unless you intentionally want every deploy to migrate.

## Documentation

- `docs/architecture/mvp-application.md`
- `docs/architecture/authentication-design.md`
- `docs/architecture/database-design.md`
- `docs/cloudflare-learning/mvp.md`
- `docs/cloudflare-learning/phase-3.md`

## Known limitations

- Email is local outbox only until you configure a provider.
- D1 rate limits are for low traffic; revisit before scale.
- `organization_files` table exists for future private storage; R2 is not wired.
- Multi-organization users pick an org in the UI; authorization always reloads memberships from D1.
