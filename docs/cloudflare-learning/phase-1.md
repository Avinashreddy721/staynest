# Phase 1 — Cloudflare learning notes

Phase 1 sets up the toolchain and proves that the browser can call the Worker. It does not create Cloudflare resources and it does not deploy.

## What was installed, and why

The starting point is Cloudflare's React guide:

https://developers.cloudflare.com/workers/framework-guides/web-apps/react/

The guide's command is:

```powershell
npm create cloudflare@latest -- my-react-app --framework=react
```

Non-interactive flags used for this repository:

```powershell
npm create cloudflare@latest -- staynest-scaffold --framework=react --platform=workers --variant=react-ts --no-deploy --no-git --no-agents
```

| Flag | Effect |
| --- | --- |
| directory name | Folder and Worker name. Must be lowercase, so the scaffold could not be created directly in `StayNest` |
| `--framework=react` | React + Vite, then the Cloudflare Vite plugin |
| `--platform=workers` | Workers with static assets, not Pages |
| `--variant=react-ts` | TypeScript React template, skipping the language prompt |
| `--no-deploy` | Leaves deployment for later |
| `--no-git` | Does not create a Git repository |
| `--no-agents` | Does not add an `AGENTS.md` file |

`create-cloudflare` then ran `create-vite` with `--template react-ts`, copied `worker/index.ts`, `wrangler.jsonc`, and `tsconfig.worker.json`, and installed `@cloudflare/vite-plugin`.

Additional installs:

```powershell
npm install react-router tailwindcss @tailwindcss/vite
npm install hono zod @hono/zod-openapi @hono/swagger-ui
npm install -D vitest
npm install
npx wrangler types
```

## How the pieces fit

**Vite** builds the React application and, through `@cloudflare/vite-plugin`, also builds the Worker. `npm run dev` is `vite`. One process serves both sides.

**The Vite plugin** reads `wrangler.jsonc`. In development it executes `worker/index.ts` with the Workers runtime (`workerd`) instead of a plain Node server. That keeps local behavior close to a later deployment.

**Wrangler** is the project-local CLI. This phase uses it to generate `worker-configuration.d.ts`. The `deploy` script calls `wrangler deploy` only when someone chooses to deploy. It was not run.

**Static assets** are the built files from `src/`. `not_found_handling: "single-page-application"` sends unknown navigations to `index.html`, which is what React Router needs for client-side URLs.

**The Worker** is the API. `main` is `worker/index.ts`. `run_worker_first: ["/api/*"]` sends every `/api/*` request to Hono even if a person opens that URL directly in the browser.

**Hono** is the router inside the Worker. It is not a second deployable. Zod describes the health JSON, and `@hono/zod-openapi` turns that description into `/api/openapi.json`. Swagger UI reads that file at `/api/docs`.

## Configuration choices

`compatibility_date` is `2026-11-30`. That is the newest date the `workerd` binary inside `@cloudflare/vite-plugin@1.70.2` will start. `2026-12-02` was rejected at `npm run dev` with: the Worker requires that date, but the newest date supported by this server binary is `2026-11-30`. Move the date forward when the plugin's runtime accepts it.

`compatibility_flags` includes `nodejs_compat`, which exposes Node.js built-ins should a later library need them.

`observability.enabled` is true, logs are sampled at 100%, and traces are sampled at 1%. Those settings matter after deployment. They do not create a dashboard resource by themselves.

`upload_source_maps` is true so a future deployed stack trace can point at TypeScript.

No `account_id`, no `[[d1_databases]]`, and no `[[r2_buckets]]`. Inventing those values would point the Worker at resources that do not exist, and Wrangler can provision resources automatically when some binding fields are present. Leaving them out keeps this phase local.

## Local checks from this phase

```powershell
npm run typecheck
npm test
npm run build
npm run dev
```

While `npm run dev` is running:

- Open the printed localhost URL and confirm the home page shows **Connected**, status `ok`, and application `StayNest`.
- Open `http://localhost:5173/api/health` and confirm the JSON body.
- Open `http://localhost:5173/api/docs` for the OpenAPI UI.

`npm run build` is the production bundle: `dist/client` for the browser and `dist/staynest` for the Worker, including a generated Wrangler config that points at those build artifacts. Preview that output with `npm run preview` before any deployment.

## Left for a later phase

Create any Cloudflare resources in the dashboard first. Then add their real identifiers to `wrangler.jsonc`, run `npx wrangler types`, and use the binding from `env` inside the Worker. The React app still cannot touch those bindings directly. It keeps calling `/api/...`, and the Worker uses the binding.

Deployment, custom domains, secrets, and dashboard verification stay manual.
