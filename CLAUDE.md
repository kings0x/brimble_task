# CLAUDE.md — Agent Operating Document

> Read this first, every session, before touching any file.
> After reading this, go to NAV.md to find where you need to go.

---

## What We Are Building

A **mini Brimble** — a self-hosted PaaS deployment pipeline that boots entirely with `docker compose up`.

A user pastes a GitHub URL into a one-page UI. The system:
1. Clones the repo
2. Builds it into a container image using Railpack (zero Dockerfiles)
3. Runs the container via Docker
4. Registers a live route in Caddy's admin API
5. Returns a clickable URL to the user

All of this happens while streaming build logs to the UI in real time over SSE.

This is a take-home task for a Fullstack/Infra Engineer role at Brimble (https://brimble.io).

---

## Evaluation Scoring (Know What Matters Most)

| Criteria | Weight |
|---|---|
| Hard requirements (docker compose, streaming logs, Brimble feedback) | 30% |
| End-to-end works | 20% |
| Pipeline design (Railpack → Docker → Caddy) | 20% |
| Code quality and project structure | 15% |
| Frontend UX and API design | 5% |
| Brimble feedback quality | 5% |
| README + reasoning | 5% |

The pipeline and the streaming logs are what win this. Do not sacrifice those for polish.

---

## Full Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | Vite + TanStack Router + TanStack Query | One-page deployment UI |
| Backend | TypeScript + Hono | API server, pipeline orchestration |
| Database | SQLite via better-sqlite3 | Deployment state + log persistence |
| Builder | Railpack CLI | Zero-config container image builder |
| Runtime | Docker (via host Docker socket) | Runs built containers as siblings |
| Ingress | Caddy v2 | Reverse proxy with live admin API routing |
| Containerisation | Docker Compose | Full stack on one command |

---

## Architecture

```
User Browser
     │
     ▼
Caddy :80  ◄──────────────────────────────────────────┐
     │                                                 │
     ├── /*  ─────────────► Frontend (Vite, static)   │
     │                                                 │
     ├── /api/* ───────────► API (Hono, TypeScript)   │
     │                            │                   │
     │                     ┌──────▼──────┐            │
     │                     │  Pipeline   │            │
     │                     │  clone.ts   │            │
     │                     │  build.ts ──┼──► Railpack│
     │                     │  run.ts ────┼──► Docker  │
     │                     │  caddy.ts ──┼────────────┘
     │                     └──────┬──────┘
     │                            │
     │                     ┌──────▼──────┐
     │                     │   SQLite    │
     │                     │ deployments │
     │                     │    logs     │
     │                     └─────────────┘
     │
     └── /app-:id/* ────────► Running container (dynamic Caddy route)
```

---

## Request Flows

### Deployment submission
```
User submits GitHub URL
→ POST /api/deployments
→ API creates DB record (status: pending)
→ API fires pipeline async (non-blocking)
→ Returns { deploymentId } immediately
→ Frontend opens SSE for logs + polls status
→ Pipeline: clone → build → run → caddy
→ DB status updated at every step
→ On caddy step: URL written to deployments record
```

### Visiting a deployed app
```
User visits /app-:id/
→ Caddy matches dynamically registered route
→ Proxies to container on its host port (e.g. 4001)
→ Response flows back through Caddy to user
→ User never sees the port number
```

### Live log streaming
```
Frontend opens EventSource('/api/deployments/:id/logs')
→ API registers SSE connection in lib/sse.ts
→ Pipeline emits lines to sse.ts as Railpack produces them
→ sse.ts pushes each line to connected browser AND writes to SQLite
→ After build: logs served from SQLite (no active stream needed)
→ Browser reconnects? Serve from SQLite immediately
```

---

## Project Structure

```
brimble-task/
├── CLAUDE.md                    ← you are here. read first.
├── AGENTS.md                    ← agent rules, git conventions, commit format
├── NAV.md                       ← root navigation. go here to find any file.
├── PHASES.md                    ← build phases. mark complete as you go.
├── docker-compose.yml           ← full stack definition
├── .env.example                 ← all env vars documented with defaults
├── README.md                    ← human-facing setup + architecture notes
│
├── frontend/
│   ├── FRONTEND_NAV.md              ← frontend-specific navigation
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.ts
│   ├── index.html
│   └── src/
│       ├── main.tsx             ← app entry point
│       ├── router.tsx           ← TanStack Router setup
│       ├── types.ts             ← shared frontend types
│       ├── api/
│       │   └── client.ts        ← ALL fetch calls. nothing scattered.
│       ├── hooks/
│       │   └── useLogStream.ts  ← SSE EventSource hook
│       ├── components/
│       │   ├── CreateModal.tsx  ← git url input + submit modal
│       │   ├── DeployList.tsx   ← all deployments list
│       │   ├── DeployCard.tsx   ← single deployment row
│       │   └── LogPanelOverlay.tsx ← renders live log lines
│       └── routes/
│           └── index.tsx        ← single page, composes all components
│
├── api/
│   ├── API_NAV.md                   ← api-specific navigation
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts             ← Hono server entry, mounts routes, /health
│       ├── types.ts             ← Deployment, DeploymentStatus, LogLine types
│       ├── db/
│       │   ├── client.ts        ← opens SQLite, exports db instance
│       │   ├── migrations.ts    ← CREATE TABLE on startup
│       │   └── queries.ts       ← ALL SQL prepared statements. nothing scattered.
│       ├── routes/
│       │   ├── deployments.ts   ← POST /deployments, GET /deployments, GET /deployments/:id
│       │   └── logs.ts          ← GET /deployments/:id/logs (SSE)
│       ├── pipeline/
│       │   ├── index.ts         ← orchestrates full pipeline, owns status transitions
│       │   ├── clone.ts         ← git clone to /tmp/deployments/:id
│       │   ├── build.ts         ← runs railpack, pipes stdout to sse.ts
│       │   ├── run.ts           ← calls docker.ts to start container
│       │   └── caddy.ts         ← POSTs route to Caddy admin API
│       └── lib/
│           ├── docker.ts        ← wraps ALL docker CLI calls
│           ├── sse.ts           ← manages SSE connections + log broadcast
│           └── ports.ts         ← allocates unique host port per deployment
│
├── caddy/
│   └── Caddyfile                ← initial config: /api/* and /* routes
│
└── sample-app/
    ├── index.js                 ← tiny Express hello-world
    └── package.json
```

---

## Key Technical Decisions

### SQLite not Postgres
Zero setup. No server init race on `docker compose up`. Postgres needs retry logic because it takes 3-5s to initialize. SQLite is a file — the API opens it and it's ready. For a single-machine take-home, SQLite is the correct choice.

### Hono not Express
Typed end-to-end, first-class TypeScript, built-in streaming/SSE helpers. Express requires `@types/express` and manual SSE setup.

### Caddy Admin API for dynamic routing
Caddy exposes a live REST API on port 2019. POST a route config → Caddy hot-reloads instantly. No restarts. This is how production PaaS platforms (Railway, Fly) handle dynamic ingress.

### Docker socket mount
API runs inside a container but must start sibling containers on the host. Mount `/var/run/docker.sock` into the API container. No Docker-in-Docker needed.

### SSE not WebSocket
Logs only flow server → client. SSE is simpler, works over plain HTTP/1.1, reconnects automatically, and Hono has first-class SSE support. WebSocket adds bidirectional complexity we don't need.

### Pipeline is async and non-blocking
`POST /deployments` returns a `deploymentId` immediately. The pipeline runs in the background. The frontend polls for status and streams logs separately. This is the correct architecture — the HTTP request should not hang for 60+ seconds while Railpack builds.

---

## Database Schema

```sql
-- deployments table
CREATE TABLE IF NOT EXISTS deployments (
  id          TEXT PRIMARY KEY,
  git_url     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending',
  image_tag   TEXT,
  port        INTEGER,
  url         TEXT,
  error       TEXT,
  created_at  INTEGER NOT NULL
);

-- logs table
CREATE TABLE IF NOT EXISTS logs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  deployment_id  TEXT NOT NULL,
  line           TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
```

### Deployment Status Machine
```
pending → building → deploying → running
                               → failed (from any step)
```

---

## Environment Variables

All defined in `.env.example`:

```bash
PORT=3000
DB_PATH=/data/brimble.db
CADDY_ADMIN_URL=http://caddy:2019
DEPLOY_BASE_URL=http://localhost
PORT_RANGE_START=4000
```

---

## External Documentation

Read these before implementing each layer. Do not guess at APIs.

| What | URL |
|---|---|
| TanStack Router | https://tanstack.com/router/latest/docs/framework/react/overview |
| TanStack Query | https://tanstack.com/query/latest/docs/framework/react/overview |
| Hono docs | https://hono.dev/docs/ |
| Hono SSE streaming | https://hono.dev/docs/helpers/streaming |
| Railpack docs | https://railpack.com/docs |
| Railpack CLI | https://railpack.com/docs/cli |
| Caddy Admin API | https://caddyserver.com/docs/api |
| Caddy reverse_proxy | https://caddyserver.com/docs/caddyfile/directives/reverse_proxy |
| better-sqlite3 API | https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md |
| Docker Engine API | https://docs.docker.com/engine/api/v1.43/ |
| Vite config | https://vitejs.dev/config/ |
| Docker Compose healthcheck | https://docs.docker.com/compose/compose-file/05-services/#healthcheck |
| Docker Compose depends_on | https://docs.docker.com/compose/compose-file/05-services/#depends_on |

---

## Hard Requirements — Never Skip

- [ ] `docker compose up` on a clean machine boots everything, zero manual steps
- [ ] Logs stream live via SSE while build is running, not after
- [ ] Railpack builds the image — no handwritten Dockerfiles for user apps
- [ ] Caddy is the single ingress on port 80
- [ ] Caddy waits for API healthcheck before routing (`condition: service_healthy`)
- [ ] Logs persist in SQLite, viewable after build completes
- [ ] Sample app included in repo for evaluator to test with
- [ ] Brimble deploy completed + honest written feedback submitted (link + write-up in README)

---

## What NOT to Build

- No auth or multi-tenancy
- No Kubernetes
- No design system or heavy UI
- No exhaustive test coverage
- No BullMQ or job queue
- No production hardening (rate limiting, DDoS protection)
