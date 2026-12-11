# StayNest MVP application architecture

## Request flow

1. Browser loads the React SPA from Worker assets.
2. Same-origin `fetch('/api/...', { credentials: 'include' })` sends cookies.
3. Worker middleware: optional session restore → Origin check → CSRF (when session cookie present).
4. Handlers load memberships from D1 for the `organizationId` in the path.
5. Services enforce role rules; repositories use bound SQL.

## Data model (high level)

```text
organizations
  |- organization_memberships >- users
  |- properties
  |    |- rooms
  |         |- beds
  |- resident_applications
  |- resident_profiles
  |    |- stays
  |- organization_files (metadata only; R2 not wired)

users
  |- user_credentials
  |- sessions
  |- email_verification_tokens
  |- password_reset_tokens

auth_rate_limits  (D1 MVP throttle)
```

## Onboarding journey

```mermaid
sequenceDiagram
  participant V as Visitor
  participant API as Worker
  participant D1
  participant Admin

  V->>API: register
  API->>D1: user + credentials + pending application
  V->>API: verify email
  API->>D1: email_verified_at
  Admin->>API: approve
  API->>D1: membership + profile
  Admin->>API: assign stay
  API->>D1: stay active + bed occupied
```

## Security summary

- PBKDF2-SHA-256 passwords; hashed session/reset/verify tokens
- HttpOnly session cookies; double-submit CSRF; Origin allow-list
- Tenant isolation via composite FKs + membership checks
- Public registration cannot choose privileged roles
- Approval requires verified email and owner/admin role
- Active stays are occupancy source of truth

## Multi-hostel SaaS, payments, realtime

- `organization_subscriptions` links each organization to a plan; property and bed creation check plan limits (HTTP 402).
- `payments` is the ledger (integer paise, partial unique index for idempotent monthly rent). Flow: pending -> submitted -> paid; void keeps the row.
- `RealtimeHub` Durable Object fans out hints on `org:<id>` and `user:<id>` channels. The Worker authenticates before forwarding; clients refetch via normal APIs.

## Not in this MVP

- R2 uploads / KV cache
- Phone OTP, payment gateway, SMS
- Production email provider (documented as required before go-live)
