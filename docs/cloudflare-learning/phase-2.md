# Phase 2 — D1, in simple language

Phase 2 designs the StayNest schema and connects the Worker to Cloudflare D1. Batch 2 adds the binding and a connectivity check. It does not deploy, and it does not apply migrations to the remote database.

The schema is `migrations/0001_initial_schema.sql`. The table-by-table explanation is `docs/architecture/database-design.md`.

## What D1 is

D1 is Cloudflare's database for Workers. It speaks SQLite. The Worker does not open a network connection string. Wrangler config gives the Worker a binding, and the code calls that binding.

Official references:

- [D1 overview](https://developers.cloudflare.com/d1/)
- [Workers Binding API](https://developers.cloudflare.com/d1/worker-api/)
- [Migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Foreign keys](https://developers.cloudflare.com/d1/sql-api/foreign-keys/)
- [Local development](https://developers.cloudflare.com/d1/best-practices/local-development/)

## What a migration is

A migration is a versioned SQL file. Wrangler stores those files in a `migrations` folder and runs them in filename order. `0001_initial_schema.sql` is the first version. The next change should be a new file, such as `0002_something.sql`, rather than editing `0001` after it has been applied to a shared database.

When migrations are applied, Wrangler records them in a `d1_migrations` table inside that database.

StayNest sets `migrations_dir` to `migrations` on the D1 binding so Wrangler finds that folder.

## What a binding is

A binding is the name the Worker uses for a Cloudflare resource. StayNest's D1 binding is:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "staynest-db",
    "database_id": "7fa78e00-841d-4f8d-a008-3ebb01e2c257",
    "migrations_dir": "migrations"
  }
]
```

| Field | Meaning |
| --- | --- |
| `binding` | Name in Worker code: `env.DB` |
| `database_name` | Name of the database in the Cloudflare account |
| `database_id` | Cloudflare's id for that database |
| `migrations_dir` | Folder with `.sql` migration files |

After the binding was added, `npx wrangler types` regenerated `worker-configuration.d.ts` so `Env` includes `DB: D1Database`.

Only Worker code uses `env.DB`. The React app calls HTTP routes such as `/api/db/health`. It never imports D1.

## Local migration commands

List pending local migrations:

```powershell
npm run db:migrations:list:local
```

Apply migrations to the local D1 copy only:

```powershell
npm run db:migrate:local
```

Those scripts pass `--local`. Do not run the same commands without `--local` until remote apply is approved. Remote apply changes the account database.

Regenerate types after binding changes:

```powershell
npm run cf-typegen
```

## Local database and remote database

Local and remote are different copies.

- A local database lives on this computer and is used by `wrangler dev`, Vite with the Cloudflare plugin, and commands that pass `--local`.
- A remote database is the D1 database in the Cloudflare account. Commands without `--local`, and a binding with `"remote": true`, read and write that account data.

`npm run dev` uses the local copy unless remote access is turned on. Changes to the remote database are real and are not undone by stopping the dev server.

Batch 2 applies migrations locally only.

## How the Worker uses D1

```text
Browser
  |
  | GET /api/db/health
  v
Hono route (worker/routes/database-health.ts)
  |
  v
Service (worker/services/database-health-service.ts)
  |
  v
Repository (worker/repositories/database-health-repository.ts)
  |
  v
env.DB  (D1 binding)
```

The repository runs a parameterized query against `sqlite_master` to confirm the six StayNest tables exist. Public responses are only `{ "status": "ok", "database": "ready" }` or `{ "message": "Database unavailable" }`. Database ids and SQL error text are not returned to the browser.

## Tests

Vitest uses `@cloudflare/vitest-plugin`. Setup applies the same migration files to an isolated local D1 for each test file. That is separate from the database used by `npm run db:migrate:local`.

## Composite foreign keys

A normal foreign key points one column at another table, for example `properties.organization_id` to `organizations.id`.

A composite foreign key points several columns together. StayNest uses that for rooms and beds:

- A room stores `(organization_id, property_id)` and that pair must exist in `properties`.
- A bed stores `(organization_id, room_id)` and that pair must exist in `rooms`.

Why both columns matter: if a room only checked `property_id`, it could attach to a property that belongs to a different organization. Including `organization_id` in the foreign key blocks that mix-up at the database.

## Why indexes matter

Without an index, SQLite may scan many rows to find a match. Foreign keys and common filters benefit from indexes.

StayNest indexes rooms as `(organization_id, property_id, status)` and beds as `(organization_id, room_id, status)`. Those indexes:

- Help SQLite enforce and look up the composite foreign keys.
- Help list rooms for a property, or beds for a room, filtered by status.

One combined index is used instead of two overlapping indexes, so the same work is covered without storing the same columns twice.

## Database constraints versus API validation

Database constraints are rules inside SQLite: foreign keys, unique keys, and `CHECK` clauses. They run on every write, even if the write comes from a script or a future admin tool.

API validation is the Hono and Zod layer that will check request bodies before calling the database. It returns clear HTTP errors to the client.

Both layers matter:

- The API should catch bad input early and explain the problem.
- The database is the last line of defense. A missed API check must not leave broken links or invalid country codes in storage.

## Phone-number uniqueness

`users.phone` is optional and not unique in this migration.

A unique phone rule looks simple, but the same number can be typed as `9876543210`, `+91 98765 43210`, or `09876543210`. Until the application stores one normalized form, a unique index would either reject valid duplicates of the same phone or allow different spellings of the same phone.

When the product confirms that one phone equals one person, add uniqueness only after normalization is defined. Until then, do not add a unique phone index.
