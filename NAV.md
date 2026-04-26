# NAV.md — Root Navigation Index

> Use this to find any file in the project instantly.
> For deeper navigation within frontend or api, follow the links at the bottom.

---

## Agent Operating Documents

| File | Purpose |
|---|---|
| `CLAUDE.md` | Primary operating doc. Architecture, stack, decisions, hard requirements. Read first. |
| `AGENTS.md` | Agent rules, git commit format, code style, prohibited actions. |
| `NAV.md` | This file. Root navigation index. |
| `PHASES.md` | Build phases with completion tracking. Pick up from first incomplete phase. |

---

## Root Config Files

| File | Purpose |
|---|---|
| `docker-compose.yml` | Defines all services: frontend, api, caddy. Healthcheck + depends_on wired here. |
| `.env.example` | All environment variables with defaults. Copy to `.env` to run locally. |
| `README.md` | Human-facing documentation. Setup, architecture, decisions. |

---

## Frontend

> For detailed frontend navigation → see `frontend/FRONTEND_NAV.md`

| Path | Purpose |
|---|---|
| `frontend/FRONTEND_NAV.md` | Frontend navigation index — every file explained |
| `frontend/Dockerfile` | Builds and serves the Vite frontend |
| `frontend/package.json` | Frontend dependencies (Vite, TanStack Router, TanStack Query) |
| `frontend/vite.config.ts` | Vite config — proxy /api to api service in dev |
| `frontend/index.html` | HTML entry point |
| `frontend/src/main.tsx` | App entry point — QueryClientProvider + RouterProvider |
| `frontend/src/router.tsx` | TanStack Router config — single / route |
| `frontend/src/types.ts` | Shared frontend types: Project, Deployment, DeploymentStatus, LogLine |
| `frontend/src/api/client.ts` | ALL fetch calls live here. Nothing scattered. |
| `frontend/src/hooks/useLogStream.ts` | SSE EventSource hook — opens stream, appends lines to state |
| `frontend/src/components/CreateModal.tsx` | Modal for creating a project and first deployment from a GitHub URL |
| `frontend/src/components/DeployList.tsx` | Project-scoped deployment history with auto-polling |
| `frontend/src/components/DeployCard.tsx` | Single deployment row — status, repo, url, image tag |
| `frontend/src/components/LogPanelOverlay.tsx` | Slide-up live log panel with copy/download controls |
| `frontend/src/routes/index.tsx` | Workspace page plus per-project detail/deployment views |

---

## API

> For detailed API navigation → see `api/API_NAV.md`

| Path | Purpose |
|---|---|
| `api/API_NAV.md` | API navigation index — every file explained |
| `api/Dockerfile` | Builds API — Node 20 alpine, installs railpack + git |
| `api/package.json` | API dependencies (Hono, better-sqlite3, uuid, tsx) |
| `api/tsconfig.json` | TypeScript config — strict mode, ESNext |
| `api/src/index.ts` | Hono server entry — mounts routes, /health, runs migrations |
| `api/src/types.ts` | Shared backend types: Project, Deployment, DeploymentStatus, LogLine |

### Database Layer
| Path | Purpose |
|---|---|
| `api/src/db/client.ts` | Opens SQLite connection, exports `db` instance |
| `api/src/db/migrations.ts` | Runs project/deployment/log schema creation and resets old incompatible deployment-only state |
| `api/src/db/queries.ts` | ALL SQL prepared statements for projects, deployments, and logs |

### Routes
| Path | Purpose |
|---|---|
| `api/src/routes/projects.ts` | POST /projects, GET /projects, GET /projects/:id/deployments, POST /projects/:id/redeploy |
| `api/src/routes/deployments.ts` | GET /deployments/:id |
| `api/src/routes/logs.ts` | GET /deployments/:id/logs — SSE endpoint |

### Pipeline
| Path | Purpose |
|---|---|
| `api/src/pipeline/index.ts` | Orchestrator — runs all steps, owns status transitions |
| `api/src/pipeline/clone.ts` | git clone to /tmp/deployments/:id |
| `api/src/pipeline/build.ts` | Runs railpack, streams output to SSE manager |
| `api/src/pipeline/run.ts` | Starts Docker container via docker.ts |
| `api/src/pipeline/caddy.ts` | POSTs route to Caddy admin API |

### Lib / Utilities
| Path | Purpose |
|---|---|
| `api/src/lib/docker.ts` | Wraps ALL Docker CLI calls — run, stop, remove, status |
| `api/src/lib/sse.ts` | Manages SSE connections — broadcast, register, close |
| `api/src/lib/ports.ts` | Allocates unique host ports per deployment |

---

## Caddy

| Path | Purpose |
|---|---|
| `caddy/Caddyfile` | Initial static config — /api/* and /* routes. Admin API on :2019. |

---

## Sample App

| Path | Purpose |
|---|---|
| `sample-app/index.js` | Tiny Express hello-world for testing deploys |
| `sample-app/package.json` | Node package — Express dependency |

---

## Navigation to Sub-Indexes

| Sub-area | Navigation file |
|---|---|
| Frontend internals | `frontend/FRONTEND_NAV.md` |
| API internals | `api/API_NAV.md` |

---

## Key Relationships (What Calls What)

```
routes/projects.ts
  → pipeline/index.ts (fires async on create and redeploy)
  → db/queries.ts (reads/writes projects and deployments)

pipeline/index.ts
  → pipeline/clone.ts
  → pipeline/build.ts → lib/sse.ts (broadcasts logs)
  → pipeline/run.ts   → lib/docker.ts, lib/ports.ts
  → pipeline/caddy.ts
  → db/queries.ts (status updates)

routes/deployments.ts
  → db/queries.ts (reads one deployment by id)

routes/logs.ts
  → lib/sse.ts (registers SSE connection)
  → db/queries.ts (serves persisted logs)

lib/sse.ts
  → db/queries.ts (persists every log line)
```
