# Database design

This document covers the StayNest D1 schema.

- Applied locally and remotely: `migrations/0001_initial_schema.sql`
- Applied locally only: `migrations/0002_authentication_and_resident_onboarding.sql`
- Applied locally only: `migrations/0003_password_reset_and_organization_files.sql`

`wrangler.jsonc` binds the database as `DB` → `staynest-db`. Apply migrations locally with `npm run db:migrate:local`. Remote apply is a separate manual step and was not run for `0002` or `0003`.

StayNest is multi-organization from the first schema. The first installation can be one PG, stored as one organization with one property. More organizations and properties use the same tables.

## Tables

| Table | Purpose |
| --- | --- |
| `organizations` | A tenant. Every property belongs to one organization. |
| `users` | A person who can later sign in. No password or session data is stored. |
| `organization_memberships` | Links a user to an organization and records that person's role there. |
| `properties` | One accommodation site, such as one PG building, owned by an organization. |
| `rooms` | A room inside one property. |
| `beds` | A bed inside one room. This is the unit a resident will occupy later. |

## Relationships

```text
organizations
  |-- organization_memberships >-- users
  '-- properties
        '-- rooms
              '-- beds
```

- A user can belong to more than one organization through separate membership rows.
- A membership belongs to one organization and one user.
- A property belongs to one organization.
- A room belongs to one property, and that property must be in the same organization as the room.
- A bed belongs to one room, and that room must be in the same organization as the bed.

## Keys

Primary keys are `id` on every table. The value is a UUID string, for example `018f1c7e-7b3a-7c2a-8f1e-6a5b4c3d2e1f`. SQLite does not generate UUIDs. The application will create them with `crypto.randomUUID()` when inserts are implemented.

The SQL `CHECK` on each `id` verifies the 8-4-4-4-12 shape with `length` and `substr`. An earlier hex `GLOB` pattern was rejected by D1 at insert time with `LIKE or GLOB pattern too complex`. Lowercase hex validation stays in the application layer.

Foreign keys:

| Child | References | On delete | On update |
| --- | --- | --- | --- |
| `organization_memberships.organization_id` | `organizations.id` | `RESTRICT` | `CASCADE` |
| `organization_memberships.user_id` | `users.id` | `RESTRICT` | `CASCADE` |
| `properties.organization_id` | `organizations.id` | `RESTRICT` | `CASCADE` |
| `rooms (organization_id, property_id)` | `properties (organization_id, id)` | `RESTRICT` | `CASCADE` |
| `beds (organization_id, room_id)` | `rooms (organization_id, id)` | `RESTRICT` | `CASCADE` |

`RESTRICT` means a parent row cannot be deleted while a child still points at it. Deleting an organization does not silently delete its properties, rooms, and beds. Those rows have to be removed on purpose first.

The room and bed foreign keys include `organization_id`. A room cannot point at a property from another organization, and a bed cannot point at a room from another organization. `UNIQUE (organization_id, id)` on `properties` and `rooms` exists so those composite foreign keys have a matching key.

## Tenant isolation

Hiding a property in the React app does not protect another organization's data. The database structure stops cross-organization links. It does not stop a query that forgets the organization filter.

When repositories are written, every read and write for tenant data must include the caller's `organization_id` in the SQL. Membership is how the API will later know which organizations a user may access. That check is not implemented in this batch.

`users` is the one table that is not owned by a single organization. The same person can have memberships in more than one organization. Email is unique across the whole database so that person is one row.

### Phone numbers

`users.phone` is optional. There is no unique index on phone in this migration.

Reasons:

- The product has not confirmed that one phone number must identify exactly one person.
- The same number can appear with spaces, country codes, or leading zeros. A unique index on the raw text would treat those as different values.
- Uniqueness should wait until the application stores one normalized form, for example E.164, and the product rule is approved.

Until then, the column only rejects blank strings when a value is present. Duplicate phone values are allowed at the database layer.

## Properties, rooms, and beds

A property is one site. Men's and women's accommodation are configured on the property:

| `properties.accommodation_gender` | Meaning |
| --- | --- |
| `men` | Every room in the property is for men. |
| `women` | Every room in the property is for women. |
| `segregated` | The property contains both, and each room chooses `men` or `women`. |

`rooms.accommodation_gender` is `men` or `women`. Triggers reject a men's room in a women's property, a women's room in a men's property, and a change that would make a single-gender property disagree with rooms already stored. A `segregated` property accepts both room values. Beds do not have their own gender. A bed follows its room.

Room status is the room's operating state: `active`, `maintenance`, or `inactive`. Bed status is the bed's state: `available`, `occupied`, `reserved`, or `out_of_service`. Room capacity is the number of bed rows, so there is no separate capacity column that can drift from the beds.

`code` is unique per organization on properties, and unique per property on rooms. Bed `label` is unique per room. The first PG can therefore use simple codes such as `main` and `101` without colliding with a future property.

## Columns intentionally absent from migration 0001

Migration `0001` deliberately left out authentication and onboarding tables. Those arrive in `0002` and `0003`.

Still absent: booking/payment/food/facility/complaint tables and phone OTP.

## Constraints and indexes

Every table is a `STRICT` table, which Cloudflare recommends so stored values match the declared types. Status, role, and gender columns use `CHECK`. Slugs, codes, labels, and emails are stored lowercase. Country codes, when present, must be exactly two uppercase letters A–Z (`GLOB '[A-Z][A-Z]'`). Values such as `I1`, `in`, or `IND` are rejected.

Unique constraints, which SQLite indexes automatically:

| Constraint | Why |
| --- | --- |
| `organizations.slug` | One stable name per tenant |
| `users.email` | One account row per person |
| `organization_memberships (organization_id, user_id)` | A person joins an organization once |
| `properties (organization_id, id)` | Target key for room foreign keys |
| `properties (organization_id, code)` | Property codes do not collide inside a tenant |
| `rooms (organization_id, id)` | Target key for bed foreign keys |
| `rooms (property_id, code)` | Room codes do not collide inside a property |
| `beds (room_id, label)` | Bed labels do not collide inside a room |

`users.phone` has no unique constraint. See [Phone numbers](#phone-numbers).

Extra indexes:

| Index | Why |
| --- | --- |
| `idx_organization_memberships_user_id` | Find every organization for one user |
| `idx_properties_organization_status` | List a tenant's properties by status |
| `idx_rooms_organization_property_status` | Covers rooms FK `(organization_id, property_id)` and status filters |
| `idx_beds_organization_room_status` | Covers beds FK `(organization_id, room_id)` and status filters |

SQLite can use the left columns of a composite index. One three-column index on rooms or beds is enough for the composite foreign key and for listing by status. Separate `(property_id, status)` and `(room_id, status)` indexes were removed to avoid redundancy.

`created_at` and `updated_at` are UTC timestamps stored as text, such as `2026-12-02T11:15:01.123Z`. Inserts can omit them. An update that does not set `updated_at` is filled by a trigger.

## Assumptions waiting for approval

- Membership roles are `owner`, `admin`, `staff`, and `resident`.
- The first site is one organization and one property. The schema does not special-case that.
- Address fields are optional.
- Binding name is `DB`. Database name is `staynest-db`.

## Authentication and onboarding schema (local)

SQL: `migrations/0002_authentication_and_resident_onboarding.sql`.  
Workflow detail: `docs/architecture/authentication-design.md`.

### Additive change to existing tables

| Change | Why |
| --- | --- |
| `users.email_verified_at TEXT NULL` | Marks verified email ownership. Absent in `0001`. |
| `UNIQUE INDEX uq_beds_organization_id (organization_id, id)` | Lets `stays` use a composite FK to beds the same way rooms/properties already do. |

`0001` is not rewritten. These are forward-only changes in `0002`.

### Tables from `0002`

| Table | Purpose |
| --- | --- |
| `user_credentials` | One password hash + algorithm per user |
| `sessions` | Server-side sessions; stores `token_hash` only |
| `email_verification_tokens` | Single-use expiring email proof; stores `token_hash` only |
| `resident_applications` | Public join requests and admin decisions |
| `resident_profiles` | Minimal org-scoped resident details after approval |
| `stays` | Accommodation history and bed assignment after approval |

### Tables from `0003`

| Table | Purpose |
| --- | --- |
| `password_reset_tokens` | Single-use expiring password-reset proof; stores `token_hash` only |
| `organization_files` | Metadata for private R2 objects owned by an organization |

### Relationship sketch

```text
users
  |-- user_credentials
  |-- sessions
  |-- email_verification_tokens
  |-- password_reset_tokens
  |-- organization_memberships
  |     '-- resident_profiles
  |           '-- stays --> properties / rooms / beds
  |           '-- organization_files (resident_document)
  '-- resident_applications --> organizations
        optional requested_property_id --> properties

organizations
  '-- organization_files --> optional property / resident_profile
```

### Important constraints

| Constraint | Effect |
| --- | --- |
| Unique `sessions.token_hash` | Session lookup by hash |
| Unique `email_verification_tokens.token_hash` | Verification lookup by hash |
| Partial unique open verification token per user | New email request must clear the previous unused token |
| Partial unique open password-reset token per user | New reset request must clear the previous unused token |
| Partial unique pending application per `(organization_id, user_id)` | Reapply after rejection; no second pending row |
| Unique resident profile per `(organization_id, user_id)` | One profile per tenant membership |
| Partial unique active stay per bed | No two active occupants on one bed |
| Partial unique active stay per resident profile | No two active stays for one resident |
| Stays room/property and bed/room triggers | Keep accommodation hierarchy consistent |
| Unique `(organization_id, object_key)` on files | One metadata row per R2 key inside a tenant |
| File category CHECKs | Logos, property images, and resident documents keep required links |

### Bed status and stays

`beds.status` values from `0001` remain: `available`, `occupied`, `reserved`, `out_of_service`.

`stays` is the assignment source of truth for who has a bed. `beds.status` stays an operational flag updated by the application in the same D1 batch as stay activation/completion. No auto-sync trigger is included in `0002`, to avoid fighting manual `out_of_service` updates.

### Explicitly not in `0002` / `0003`

- Phone OTP table
- Date of birth or other sensitive PII on resident profiles
- Any rewrite of migration `0001`
- Remote apply of `0002` / `0003`
