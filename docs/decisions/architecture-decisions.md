# Architecture decisions

## 1. One Worker for the interface and the API

The React guide's Workers template serves the built SPA as static assets and runs `worker/index.ts` for the API. StayNest keeps that shape.

A separate backend project would need a second dev server, a Vite proxy, and CORS rules that do not exist in production, where the browser and the API share an origin. Relative URLs such as `/api/health` work in `npm run dev` and in a later deployment without changes.

## 2. React Router as a library

Cloudflare's React Router framework guide is a different starter. Its SPA mode is not the path recommended with the Cloudflare Vite plugin. This project starts from `--framework=react` and adds the `react-router` package for `BrowserRouter`, `Routes`, and `Route`.

Phase 1 has one route, `/`. Product areas are listed in the shell and have no routes yet.

## 3. Tailwind CSS v4 through Vite

Tailwind v4 is installed with `@tailwindcss/vite` and imported from `src/index.css` with `@import "tailwindcss"`. The plugin is registered in `vite.config.ts` before `cloudflare()`, and `cloudflare()` stays the official plugin call with no extra options. There is no PostCSS config and no `tailwind.config.js`.

## 4. Hono, Zod, and OpenAPI inside the Worker

The scaffold's inline `fetch` handler was replaced by Hono so routes, middleware, and services can grow without a second runtime. `@hono/zod-openapi` makes the health schema both the runtime description and the OpenAPI document at `/api/openapi.json`. `@hono/swagger-ui` renders `/api/docs`.

The health payload is produced by `worker/services/health-service.ts` and typed by `shared/types/health.ts`, so the browser and the API share one definition of the JSON.

## 5. Feature directories without feature code

Authentication, admin, residents, properties, rooms, bookings, payments, food, facilities, and complaints each have an empty directory under `src/features/` and `worker/features/`. Repositories have an empty directory too. No handlers, tables, or screens exist for those areas.

## 6. D1 binding without remote migration apply

`wrangler.jsonc` binds D1 as `DB` to the existing `staynest-db` database. Migrations stay in `migrations/` and are applied locally with `--local` first. Remote migration apply and deployment stay manual.

React never reads D1. Routes call services, services call repositories, and repositories use `env.DB` with parameterized SQL.

## 8. UUID checks without complex GLOB

D1 rejected the original per-character hex `GLOB` on primary keys with `LIKE or GLOB pattern too complex` during inserts. `0001_initial_schema.sql` now checks UUID shape with `length` and `substr`. Full hex validation belongs in application code that generates ids with `crypto.randomUUID()`.

Observability logs and traces are enabled in config so a future deployment records structured JSON logs. The compatibility date is `2026-11-30`, the newest date the installed Vite plugin runtime accepts, with `nodejs_compat`.

## 7. Tests call the Hono app directly

`tests/health.test.ts` uses `app.request`. That exercises routing, the health JSON, the OpenAPI document, and the API 404 without starting Vite. The browser check during `npm run dev` covers the Worker runtime and the React shell.
