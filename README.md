# StayNest

StayNest is a multi-hostel management SaaS. The React frontend and Hono API run as one Cloudflare Worker (`staynest-app`) with Cloudflare D1 and one Durable Object for realtime.

**Model:** each *organization* is a subscriber (a hostel business). A subscriber can run several *properties* (hostels) from one login, within the limits of its plan. Residents apply to a hostel, get approved, are assigned a bed, and pay rent and deposits by cash or online (UPI / bank transfer reference). Staff screens update live.

**Status:** local MVP complete; nothing is deployed by the coding agent. There is **no payment gateway**: "online" means the resident reports a UPI/bank payment with a reference and staff confirm it; cash is recorded by staff.

## Quick local start (PowerShell)

```powershell
cd C:\Users\avina\OneDrive\Desktop\cloudflare_dev\Staynest
npm install
npm run db:migrate:local
Copy-Item .dev.vars.example .dev.vars
# Edit .dev.vars: set BOOTSTRAP_SECRET (and optionally PLATFORM_ADMIN_SECRET)
npm run typecheck
npm test
npm run build
npm run dev
```

Open `http://localhost:5173`.

## Roles and workflow

| Role | Scope | Can do |
| --- | --- | --- |
| Subscriber owner | Their organization | Everything, including subscription view and voiding payments |
| Admin | Organization | Properties, rooms, beds, applications, stays, payments (incl. void) |
| Staff | Organization | Review applications, assign stays, record cash, confirm/reject online payments |
| Resident | Own data only | Apply, view stay, pay (online claim), see payment history |

### Hostel owner journey

1. Visit `/signup` and create a business plus owner account (starts a 14-day trial: 1 property, 20 beds).
2. Verify email (local: **Load local token** on `/verify-email`), sign in.
3. Add properties, rooms (with monthly rent and security deposit) and beds. Plan limits are enforced; going over returns HTTP 402.
4. Review applications under `/admin/applications`. Approving can reserve a bed and create the deposit and first-rent charges in one step.
5. Track money under `/admin/payments`: record cash, confirm or reject online claims, generate monthly rent, void mistakes (reason required, audit row kept).

### Resident journey

1. Register at `/register?org=<slug>` (or apply to another hostel while signed in) with phone, move-in date, sharing preference, emergency contact.
2. Follow the application status; withdraw if needed.
3. After approval, see the stay and pending charges under `/resident/payments`. Pay by UPI/bank and submit the reference; staff confirm. Cash is paid to staff and recorded by them.

### Payments

Ledger kinds: `booking`, `security_deposit`, `rent`, `other`. Status flow: `pending` -> `submitted` (resident claim) -> `paid` (staff confirm), or staff record cash directly. Staff can reject a claim back to `pending`. Amounts are integer paise. Monthly rent generation is idempotent per resident per month.

### Subscriptions

Plans (placeholder prices, edit in `migrations/0005_saas_subscriptions_payments.sql` before go-live):

| Plan | Properties | Beds | Price / month |
| --- | --- | --- | --- |
| trial (not public) | 1 | 20 | free, 14 days |
| starter | 2 | 100 | INR 999 |
| growth | 10 | 500 | INR 2,999 |
| scale | 50 | 5,000 | INR 7,999 |

There is no billing integration. After a subscriber pays you, activate the plan yourself with the operator endpoint (secret kept out of the browser):

```powershell
$body = '{"planId":"growth","status":"active","currentPeriodEnd":"2027-01-31T00:00:00Z"}'
$body | curl.exe -X PUT "https://staynest-app.myapp-721.workers.dev/api/platform/organizations/<ORG_ID>/subscription" `
  -H "X-Platform-Secret: <PLATFORM_ADMIN_SECRET>" -H "Content-Type: application/json" --data-binary "@-"
```

Check the request schema at `/api/docs`. If `PLATFORM_ADMIN_SECRET` is unset the endpoint returns 404. Expired or cancelled subscriptions return 402 for adding properties/beds; existing data stays readable.

### Realtime

A `RealtimeHub` Durable Object (WebSocket Hibernation) holds one channel per organization (`org:<id>`, staff) and per user (`user:<id>`, residents/applicants). The Worker authenticates the cookie session, membership and `Origin` before forwarding the upgrade. Events are hints (`application.submitted`, `payment.submitted`, ...); the browser refetches through the normal authorized APIs, so a missed event only delays an update. Publishing is best-effort and never fails a request. Clients reconnect with backoff and resync after reconnecting. The header shows a "Live" indicator.

## Frontend routes

| Path | Audience |
| --- | --- |
| `/` | Public landing with pricing |
| `/signup` | Subscriber (hostel owner) signup |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Auth |
| `/setup` | First-owner bootstrap (dev) |
| `/admin/*` | owner / admin / staff (incl. `/admin/payments`) |
| `/resident/*` | resident (incl. `/resident/payments`) |
| `/applicant` | Signed-in user awaiting membership |

Sessions use HttpOnly cookies. CSRF uses the readable `sn_csrf` cookie and `X-CSRF-Token` header. Tokens are never stored in `localStorage`.

## Backend API groups

- `/api/auth/*` register, verify, login, logout, me, passwords
- `/api/signup` create subscriber organization
- `/api/plans` public plan list
- `/api/me/applications`, `/api/organizations/:id/resident-applications` apply / withdraw
- `/api/organizations/:organizationId/*` org, subscription, properties, rooms, beds, applications, residents, stays, payments, dashboards
- `/api/organizations/:organizationId/realtime`, `/api/realtime/me` WebSocket upgrades
- `/api/platform/organizations/:id/subscription` operator only (`X-Platform-Secret`)
- `/api/bootstrap/first-owner` one-time owner setup
- `/api/dev/email-outbox` local email tokens only (`APP_ENV` is not production)
- `/api/health`, `/api/db/health`, `/api/docs`, `/api/openapi.json`

## D1 migrations

| Migration | Local | Remote |
| --- | --- | --- |
| `0001` | Applied | Applied earlier |
| `0002` - `0004` | Applied | You apply |
| `0005` SaaS, subscriptions, payments | Applied | You apply |

`0005` adds plans, subscriptions (existing organizations are backfilled to an active `scale` plan so nothing breaks), application detail columns, room price columns and the payments ledger.

```powershell
npm run db:migrations:list:local
npm run db:migrate:local
npm run db:migrations:list:remote
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local Vite + Worker |
| `npm test` | Vitest (Workers + D1) |
| `npm run typecheck` | TypeScript project references |
| `npm run lint` | oxlint |
| `npm run build` | Client + Worker build |
| `npm run cf-typegen` | Regenerate `worker-configuration.d.ts` |

## Configuration

`wrangler.jsonc`:

- Worker name: `staynest-app`
- D1 binding `DB` -> `staynest-db`
- Durable Object binding `REALTIME` -> `RealtimeHub` (created by the `v1-realtime-hub` migration on first deploy)
- Vars: `APP_ENV`, `ALLOWED_ORIGINS`, `SESSION_TTL_SECONDS`
- KV `staynest_cache` is bound with `remote: true` but not used by app code. Tests and `npm run dev` open a remote connection because of it, which makes them slower and prints a harmless "close timed out" warning. Remove the binding if you do not need it.

Secrets (not in git):

- `BOOTSTRAP_SECRET` needed only until the first owner exists
- `PLATFORM_ADMIN_SECRET` operator key for activating subscriptions
- Email provider credentials, before production mail

## Production preparation (manual)

1. Apply remote migrations (you run this):

```powershell
npx wrangler d1 migrations apply staynest-db --remote
```

2. Set secrets and vars. In the dashboard, add `PLATFORM_ADMIN_SECRET` under Runtime variables and secrets, and set `APP_ENV=production` (lowercase) and `ALLOWED_ORIGINS` to your real origin. The realtime WebSocket rejects origins not on this list.

3. Build and deploy:

```powershell
npm run build
npx wrangler deploy
```

4. Bootstrap or sign up the first account against the deployed Worker, then delete or rotate `BOOTSTRAP_SECRET`.

5. Configure a real email provider before public signup / password reset in production. Until then, production auth mail fails closed.

### GitHub Workers Builds (optional)

Build command `npm run build`, deploy command `npx wrangler deploy`. Do not auto-run remote D1 migrations from CI unless you intend every deploy to migrate.

## Documentation

- `docs/architecture/mvp-application.md`
- `docs/architecture/authentication-design.md`
- `docs/architecture/database-design.md`

## Known limitations

- No payment gateway: online payments are resident-reported and staff-confirmed. Plan billing is manual.
- Plan prices are placeholders.
- First-month rent is not prorated. No refunds, complaints or notices yet.
- Signed-in residents who already belong to a hostel have no UI to apply to a second one (applicants without a membership do).
- Email is local outbox only until a provider is configured.
- D1 rate limits are for low traffic; signup shares the `register` rate-limit bucket.
- `organization_files` exists for future private storage; R2 is not wired.
