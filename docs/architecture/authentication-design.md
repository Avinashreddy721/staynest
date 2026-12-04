# Authentication and resident onboarding design

**Status: Batch 3 authentication APIs implemented locally. Schema applied to local D1 (`0002`, `0003`). Frontend auth screens are not in this batch.**

Local D1 has migrations `0002` and `0003`. Remote D1 has not been migrated by the coding agent. This document describes the authentication model and the implemented Worker behavior.

## Goals

- Public visitors can register to join a PG organization.
- Email must be verified before an admin can approve the application.
- Public registration never assigns `owner`, `admin`, or `staff`.
- Approval creates a `resident` membership and a resident profile in one atomic D1 batch (Batch 4).
- Room and bed assignment happens later through `stays`, not at registration.
- Sessions use HttpOnly cookies. Tokens and passwords are never stored in `localStorage`.

## Request flow

```mermaid
sequenceDiagram
  participant Browser
  participant Worker as Hono Worker
  participant Auth as Auth service
  participant D1
  participant Mail as Email provider

  Browser->>Worker: POST /api/auth/register
  Worker->>Auth: validate + rate limit
  Auth->>D1: batch user + credentials + pending application
  Auth->>D1: store verification token hash
  Auth->>Mail: send raw verification token
  Worker-->>Browser: 201 user (unverified, no membership)
```

```mermaid
sequenceDiagram
  participant Browser
  participant Worker as Hono Worker
  participant D1

  Browser->>Worker: POST /api/auth/login (Origin allowed)
  Worker->>D1: verify password hash (PBKDF2)
  Worker->>D1: insert session token_hash
  Worker-->>Browser: Set-Cookie session + CSRF
  Browser->>Worker: GET /api/auth/me (Cookie)
  Worker->>D1: resolve session + memberships
  Worker-->>Browser: user + memberships from D1
```

## Existing foundation

Migration `0001` provides organizations, users, memberships, properties, rooms, and beds.

Migration `0002` adds:

- `users.email_verified_at`
- `user_credentials`, `sessions`, `email_verification_tokens`
- `resident_applications`, `resident_profiles`, `stays`

Migration `0003` adds:

- `password_reset_tokens`
- `organization_files` (R2 metadata; unused by Batch 3 APIs)

## Password hashing

| Topic | Decision |
| --- | --- |
| Algorithm | Web Crypto **PBKDF2-HMAC-SHA-256** |
| Version label | `pbkdf2-sha256-v1` in `password_algorithm` |
| Salt | 16 random bytes per password |
| Iterations | 100_000 (native Web Crypto; practical on Workers) |
| Stored hash | `saltHex$derivedKeyHex` |
| Comparison | SHA-256 digest + `crypto.subtle.timingSafeEqual` |
| Upgrade path | Add `pbkdf2-sha256-v2` with higher iterations; re-hash on successful login when `needsPasswordRehash` is true |

Plain SHA-256 is **not** used for passwords. SHA-256 is only used to hash session/verification/reset tokens before storage.

Password policy: 8–128 characters, at least one letter and one number.

## Sessions and cookies

1. Login verifies credentials.
2. Worker generates a 32-byte random session secret.
3. D1 stores `SHA-256(secret)` only.
4. Browser receives the raw secret in an HttpOnly cookie.

| Environment | Session cookie | CSRF cookie |
| --- | --- | --- |
| Production | `__Host-sn_session` | `__Host-sn_csrf` |
| Development / test | `sn_session` | `sn_csrf` |

Attributes:

- `HttpOnly` on the session cookie
- `Secure` in development and production (disabled only in automated `APP_ENV=test` so Vitest can use plain HTTP)
- `SameSite=Lax`
- `Path=/`
- Lifetime from `SESSION_TTL_SECONDS` (default seven days)

Logout sets `revoked_at`. Password change revokes other sessions and keeps the current one. Password reset revokes all sessions.

## CSRF and origin checks

- All state-changing `/api/*` requests must send an `Origin` listed in `ALLOWED_ORIGINS`.
- When a session cookie is present, state-changing requests must also send `X-CSRF-Token` matching the CSRF cookie (double-submit).
- Public auth endpoints without a session cookie skip CSRF, but still require a valid Origin.

## Email delivery

`EmailProvider` abstraction:

- `development` / `test`: `LocalEmailProvider` writes to an in-memory outbox for local testing
- `production`: `UnconfiguredEmailProvider` fails closed until you wire a real provider

Verification and reset tokens are never returned in normal API JSON responses and must not be logged.

## Rate limiting

Auth endpoints use D1 table `auth_rate_limits` (migration `0004`):

- Identity strings such as `ip:email` are SHA-256 hashed before storage
- UPSERT increments `hit_count` or resets the window when expired
- Expired rows are deleted opportunistically
- No KV / `CACHE` binding is required for the MVP

This is a low-traffic solution. Concurrent hits on the same identity can still race under load; revisit before substantial production traffic.

## Registration and verification rules

Registration:

1. Normalize email to lowercase trim.
2. Create `users` + `user_credentials`.
3. Create `resident_applications` with `status = pending`.
4. Never create membership or privileged roles.
5. Issue a single unused verification token hash.

Verification sets `users.email_verified_at`. The application stays pending. Unverified users may log in; approval (Batch 4) must still require verification.

## Password reset

Forgot-password always returns the same generic message. Reset tokens are hashed, expiring, single-use, and revoke sessions after success.

## `/api/auth/me`

Returns the authenticated user and memberships loaded from D1. Frontend-supplied roles or organization IDs are never trusted for authorization.

## Security checklist

| Topic | Response |
| --- | --- |
| SQL injection | Bound D1 parameters only |
| Tenant isolation | Organization checks on registration property; memberships loaded from D1 |
| Role escalation | Registration only creates pending resident applications |
| Email enumeration | Generic messages for resend/forgot-password |
| Token storage | SHA-256 hashes only |
| Session revoke | `revoked_at` + expiry |
| CSRF | Double-submit + Origin allow-list |

## Manual Cloudflare configuration still required

1. Apply `0002` and `0003` to remote D1 when you are ready.
2. Create a KV namespace and bind it as `CACHE` for production rate limits.
3. Configure a real email provider before production auth mail.
4. Set `APP_ENV=production`, `ALLOWED_ORIGINS`, and `SESSION_TTL_SECONDS` for the deployed Worker.
5. Deploy remains a manual step.

## Implemented endpoints

| Method | Path |
| --- | --- |
| POST | `/api/auth/register` |
| POST | `/api/auth/verify-email` |
| POST | `/api/auth/resend-verification` |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` |
| POST | `/api/auth/change-password` |
| POST | `/api/auth/forgot-password` |
| POST | `/api/auth/reset-password` |
