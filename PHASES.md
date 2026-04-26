# PHASES.md — Build Phases

> Pick up from the first phase that is NOT marked ✅.
> When you complete a phase, update its status and add completion notes.
> Commit before moving to the next phase.

---

## Phase Completion Format

When you finish a phase, update it like this:

```
## Phase N — Name
**Status:** ✅ Complete
**Completed:** <date or session note>
**Commit:** <commit hash or message>

**What was done:**
- Short bullet of what you built
- Any decisions made or deviations from the plan
- Anything the next agent should know
```

---

## Phase 0 — Repo Scaffolding
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** chore(docs): phase 0 scaffold

**What was done:**
- Created the actual `frontend`, `api`, `caddy`, and `sample-app` directory structure described in the docs
- Moved the area-specific navigation docs into `frontend/FRONTEND_NAV.md` and `api/API_NAV.md`
- Added root placeholders for `README.md`, `.env.example`, and `docker-compose.yml`
- Added phase-0 placeholder files for planned frontend, API, Caddy, and sample app entry points
- No functional implementation yet — this commit is structure and documentation scaffold only

---

## Phase 1 — Database Foundation
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(db): add sqlite client, migrations, and query layer

**Goal:** Get SQLite wired up with schema and all query functions ready before any route touches the DB.

**Files to create/edit:**
- `api/src/types.ts` — define `Deployment`, `DeploymentStatus`, `LogLine` types
- `api/src/db/client.ts` — open SQLite connection, export `db` instance
- `api/src/db/migrations.ts` — run `CREATE TABLE IF NOT EXISTS` for deployments and logs
- `api/src/db/queries.ts` — all prepared statements: createDeployment, getDeployment, getAllDeployments, updateStatus, updateDeploymentRun, insertLog, getLogsForDeployment

**Schema:**
```sql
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

CREATE TABLE IF NOT EXISTS logs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  deployment_id  TEXT NOT NULL,
  line           TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
```

**Docs:** https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md

**What was done:**
- Added strict backend deployment and log types in `api/src/types.ts`
- Implemented a SQLite client factory with WAL mode in `api/src/db/client.ts`
- Added startup migrations for `deployments` and `logs` in `api/src/db/migrations.ts`
- Implemented all deployment and log prepared statements in `api/src/db/queries.ts`
- Added a root `.gitignore` for generated artifacts and the local-only markdown docs you asked to exclude
- Follow-up on 2026-04-26: converted the local schema to a project-first model with `projects`, project-linked `deployments`, and automatic reset of the old deployment-only local DB layout

---

## Phase 2 — API Server Foundation
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(api): add Hono server foundation and buildable api package

**Goal:** Hono server running, routes mounted, /health endpoint live, env vars loaded.

**Files to create/edit:**
- `api/package.json` — dependencies: hono, better-sqlite3, @types/better-sqlite3, uuid, tsx, typescript
- `api/tsconfig.json` — strict mode, ESNext target
- `api/src/index.ts` — create Hono app, mount routes, add /health, run migrations on startup, listen on PORT
- `.env.example` — document all env vars with defaults

**Dependencies:**
```json
{
  "hono": "latest",
  "better-sqlite3": "latest",
  "uuid": "latest",
  "@types/better-sqlite3": "latest",
  "@types/uuid": "latest",
  "typescript": "latest",
  "tsx": "latest"
}
```

**Health endpoint must return:**
```json
{ "ok": true, "timestamp": 1234567890 }
```

**Docs:** https://hono.dev/docs/

**What was done:**
- Added the API package metadata, NodeNext TypeScript config, and installable dependencies for Hono, SQLite, and TS tooling
- Implemented `api/src/index.ts` to read env vars once at startup, open SQLite, run migrations, expose `/health`, and mount the route modules
- Added minimal route factories so the server structure matches the documented app shape ahead of the route implementation phase
- Installed dependencies and verified the API builds successfully with `npm run build`

---

## Phase 3 — Infrastructure Libs
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(api): add port allocation, docker wrappers, and sse manager

**Goal:** Build the three lib files that the pipeline depends on. Nothing pipeline-specific yet — just clean utilities.

**Files to create:**
- `api/src/lib/ports.ts` — allocate unique host port per deployment. Start at PORT_RANGE_START env var (default 4000). Track used ports in memory. Export `allocatePort()` and `releasePort(port)`.
- `api/src/lib/docker.ts` — wrap Docker CLI via `child_process.exec`. Export: `runContainer(imageTag, port)` → containerId, `stopContainer(containerId)`, `removeContainer(containerId)`, `getContainerStatus(containerId)` → status string
- `api/src/lib/sse.ts` — SSE connection manager. Export: `registerConnection(deploymentId, writer)`, `broadcast(deploymentId, line)`, `closeConnection(deploymentId)`. broadcast() must BOTH push to active SSE connections AND write to SQLite via queries.insertLog.

**Note on docker.ts:** Use `child_process.exec` wrapped in a Promise, not `execSync`. Parse stdout for container IDs. Handle non-zero exit codes as thrown errors.

**Docs:**
- Docker CLI: `docker run --help`, `docker stop --help`
- Node child_process: https://nodejs.org/api/child_process.html

**What was done:**
- Implemented a reusable in-memory port allocator with release support in `api/src/lib/ports.ts`
- Added the central Docker CLI wrapper in `api/src/lib/docker.ts` so container lifecycle calls stay in one place
- Built the SSE manager in `api/src/lib/sse.ts` to register connections, broadcast log lines, and persist every line through the query layer
- Re-ran the API TypeScript build after the utility layer changes to keep the backend compiling cleanly

---

## Phase 4 — Pipeline Core
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(pipeline): implement clone, build, run, and caddy pipeline

**Goal:** The full build pipeline — clone, build, run, register. Each step is its own file. The orchestrator owns status transitions.

**Files to create:**
- `api/src/pipeline/clone.ts` — git clone gitUrl to `/tmp/deployments/:id`. Export `cloneRepo(deploymentId, gitUrl): Promise<string>` (returns local path). Use `child_process.exec`. Throw on non-zero exit.
- `api/src/pipeline/build.ts` — run `railpack build <path> --tag <imageTag>`. Stream stdout/stderr line by line to `sse.broadcast(deploymentId, line)`. Export `buildImage(deploymentId, repoPath): Promise<string>` (returns imageTag).
- `api/src/pipeline/run.ts` — call `docker.runContainer(imageTag, port)`. Export `runContainer(deploymentId, imageTag): Promise<{ containerId, port }>`. Uses `ports.allocatePort()`.
- `api/src/pipeline/caddy.ts` — POST to Caddy admin API to register route. Export `registerRoute(deploymentId, port): Promise<string>` (returns the public URL). See Caddy Admin API docs.
- `api/src/pipeline/index.ts` — orchestrator. Export `runPipeline(deploymentId, gitUrl): Promise<void>`. Calls clone → build → run → caddy in sequence. Updates DB status at each step. Catches all errors, updates status to 'failed' with error message.

**Status transitions in orchestrator:**
```
start          → set status: building
clone done     → (no status change, just log)
build done     → set status: deploying
run done       → (no status change, just log)
caddy done     → set status: running, set url
any error      → set status: failed, set error message
```

**Railpack CLI:**
```bash
railpack build <directory> --tag <image-name>
```

**Caddy Admin API route registration:**
```
POST http://caddy:2019/config/apps/http/servers/srv0/routes
Content-Type: application/json

{
  "@id": "deployment-<id>",
  "match": [{ "path": ["/app-<id>/*"] }],
  "handle": [{
    "handler": "subroute",
    "routes": [{
      "handle": [{
        "handler": "reverse_proxy",
        "upstreams": [{ "dial": "host.docker.internal:<port>" }]
      }]
    }]
  }]
}
```

**Docs:**
- Railpack CLI: https://railpack.com/docs/cli
- Caddy Admin API: https://caddyserver.com/docs/api

**What was done:**
- Implemented the clone, build, run, and Caddy registration steps as separate pipeline modules
- Added live process output streaming for both git clone and Railpack builds so lines can flow into SSE as they happen
- Built the pipeline orchestrator to own status transitions, persist image/port/url updates, and clean up containers or ports when a deployment fails mid-flight
- Verified the backend still compiles after the full pipeline layer landed

---

## Phase 5 — API Routes
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(api): wire deployment and log routes to the pipeline

**Goal:** Wire the pipeline and DB to HTTP endpoints.

**Files to create:**
- `api/src/routes/deployments.ts`:
  - `POST /deployments` — validate body has gitUrl, create DB record, fire `runPipeline` async (do NOT await), return `{ id, status, createdAt }`
  - `GET /deployments` — return all deployments ordered by created_at DESC
  - `GET /deployments/:id` — return single deployment or 404
- `api/src/routes/logs.ts`:
  - `GET /deployments/:id/logs` — SSE endpoint. Set headers (`text/event-stream`, `Cache-Control: no-cache`). If build already done, stream stored logs from SQLite then close. If build in progress, register SSE connection in sse.ts and keep open. On client disconnect, call `sse.closeConnection`.

**SSE response format:**
```
data: {"line": "Step 1/5: Installing dependencies...", "ts": 1234567890}\n\n
```

**Docs:** https://hono.dev/docs/helpers/streaming

**What was done:**
- Implemented `POST /deployments`, `GET /deployments`, and `GET /deployments/:id` with validation, DB persistence, and async pipeline kickoff
- Wired `GET /deployments/:id/logs` to stream persisted log history first and then stay open for live SSE updates while a deployment is still running
- Refactored `api/src/index.ts` to compose the port allocator, SSE manager, Docker wrapper, and pipeline into the mounted route layer
- Rebuilt the API after wiring the real routes so the backend remains compiling cleanly

---

## Phase 6 — Docker Compose and Caddy Config
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** chore(infra): wire docker compose, caddy, and container builds

**Goal:** Full stack boots with one command. Healthcheck. Proper service dependencies.

**Files to create/edit:**
- `caddy/Caddyfile` — initial static config: route `/api/*` to api:3000, route `/*` to frontend:5173. Enable admin API on :2019.
- `docker-compose.yml` — services: frontend, api, caddy. API has Docker socket mount, healthcheck on /health. Caddy depends_on api with condition: service_healthy.
- `api/Dockerfile` — Node 20 alpine. Install railpack CLI. Install git (needed for clone step). Copy and build TypeScript. Install deps.
- `frontend/Dockerfile` — Node 20 alpine. Build Vite app. Serve with Caddy or nginx static.

**docker-compose.yml shape:**
```yaml
services:
  caddy:
    image: caddy:2-alpine
    ports:
      - "80:80"
      - "2019:2019"
    volumes:
      - ./caddy/Caddyfile:/etc/caddy/Caddyfile
    depends_on:
      api:
        condition: service_healthy

  api:
    build: ./api
    environment:
      - PORT=3000
      - DB_PATH=/data/brimble.db
      - CADDY_ADMIN_URL=http://caddy:2019
      - DEPLOY_BASE_URL=http://localhost
      - PORT_RANGE_START=4000
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - api-data:/data
    extra_hosts:
      - "host.docker.internal:host-gateway"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/health"]
      interval: 3s
      timeout: 5s
      retries: 10
      start_period: 10s

  frontend:
    build: ./frontend

volumes:
  api-data:
```

**Important:** The API container needs `railpack` and `git` installed. Check Railpack install docs: https://railpack.com/docs

**Linux note:** `host.docker.internal` does not resolve automatically on Linux. Both `caddy` and `api` services must have `extra_hosts: ["host.docker.internal:host-gateway"]` or deployed containers will be unreachable. This is already included in the docker-compose shape above.

**Docs:**
- Docker Compose healthcheck: https://docs.docker.com/compose/compose-file/05-services/#healthcheck
- Caddy admin API enabling: https://caddyserver.com/docs/api

**What was done:**
- Added the real Caddyfile with the admin API enabled, `/api/*` prefix stripping, and a frontend route that leaves `/app-*` available for dynamic deployment routes
- Implemented `docker-compose.yml` with the API healthcheck, Caddy `depends_on`, Docker socket mount, persistent SQLite volume, and Linux-safe `host.docker.internal` host mapping
- Replaced the API and frontend placeholder Dockerfiles with buildable container images, and added the minimal frontend package/runtime scaffold needed for the frontend image to build
- Validated the Compose file shape with `docker compose config`

---

## Phase 7 — Frontend
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(frontend): build the deployment dashboard and live log ui

**Goal:** One-page UI. Deploy form, deployment list, live log stream, status badges.

**Files to create:**
- `frontend/package.json` — deps: vite, react, react-dom, @tanstack/react-router, @tanstack/react-query, typescript
- `frontend/vite.config.ts` — proxy `/api` to `http://api:3000` in dev
- `frontend/src/types.ts` — Deployment type, DeploymentStatus union, LogLine type
- `frontend/src/api/client.ts` — `getDeployments()`, `getDeployment(id)`, `createDeployment(gitUrl)`
- `frontend/src/hooks/useLogStream.ts` — opens `EventSource('/api/deployments/:id/logs')`, appends lines to state, cleans up on unmount
- `frontend/src/components/DeployForm.tsx` — controlled input, submit calls client.createDeployment, invalidates query on success
- `frontend/src/components/DeployCard.tsx` — shows git_url, status badge (colour-coded), image_tag, url link
- `frontend/src/components/DeployList.tsx` — uses TanStack Query to fetch + auto-refetch deployments. Renders DeployCard list.
- `frontend/src/components/LogStream.tsx` — accepts deploymentId, uses useLogStream hook, renders scrollable log panel. Auto-scrolls to bottom on new lines.
- `frontend/src/routes/index.tsx` — single page. DeployForm at top, DeployList below. Clicking a deployment expands LogStream for that deployment.
- `frontend/src/router.tsx` — TanStack Router setup, single `/` route
- `frontend/src/main.tsx` — app entry, wrap with QueryClientProvider and RouterProvider

**TanStack Query polling:**
```typescript
useQuery({
  queryKey: ['deployments'],
  queryFn: client.getDeployments,
  refetchInterval: 2000, // poll every 2s while any deployment is building
})
```

**Docs:**
- TanStack Router: https://tanstack.com/router/latest/docs/framework/react/overview
- TanStack Query: https://tanstack.com/query/latest/docs/framework/react/overview

**What was done:**
- Added the frontend types, API client, SSE hook, deployment form, deployment list, deployment cards, and log stream components
- Built the single-page route around a more polished visual system with animated panels, a clear status hierarchy, and responsive layouts for mobile and desktop
- Wired the deployment list to TanStack Query polling and the log panel to EventSource with duplicate-line protection during reconnects
- Rebuilt the frontend after the UI implementation to keep the app compiling cleanly
- Follow-up on 2026-04-26: migrated the dashboard shell to the Brimble-style topbar, tabbar, create modal, deployment rows, and slide-up log overlay while preserving the existing API, polling, and SSE behavior
- Follow-up on 2026-04-26: realigned the UI around `workspace -> project -> deployments`, so Create now persists a project name, creates the project plus its first deployment, and keeps redeploys inside that project's history

---

## Phase 8 — Sample App
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** feat(infra): add a deployable sample app for evaluator testing

**Goal:** A tiny deployable app in the repo so the evaluator has something to test with immediately.

**Files to create:**
- `sample-app/package.json` — name: sample-app, main: index.js, deps: express
- `sample-app/index.js` — Express server on `process.env.PORT || 3000`. Single GET `/` returning HTML: "Hello from Brimble 🚀 — deployed via Railpack"

**This app must be deployable by Railpack without any config.** Railpack detects Node.js via package.json. The start command should be auto-detected as `node index.js`.

**What was done:**
- Added a tiny Express app with a `start` script so Railpack can detect and run it cleanly
- Made the sample app return a simple branded HTML page that also echoes the request path and runtime port to help during validation
- Installed the sample app dependencies and generated a lockfile so the evaluator has a ready-to-deploy target in the repo

---

## Phase 9 — README
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** docs(docs): write the evaluator-facing project readme

**Goal:** Human-facing README that the evaluator reads. Explains architecture decisions, how to run, what you'd do with more time.

**Must cover:**
- What this is (one paragraph)
- How to run (`docker compose up`)
- Architecture overview (can reference the diagram in CLAUDE.md)
- Why each technology was chosen (SQLite, Hono, Caddy, Railpack, SSE)
- What's missing / what you'd add with more time
- Rough time spent

**What was done:**
- Replaced the placeholder README with a full evaluator-facing guide covering the project purpose, run flow, architecture, and technology choices
- Documented how the deployment pipeline works, what the included sample app is for, and the main gaps or follow-up improvements
- Added a rough time-spent note so the README reflects the decision-making context of the build

---

## Phase 10 — End-to-End Testing
**Status:** ✅ Complete
**Completed:** 2026-04-24
**Commit:** fix(infra): complete phase 10 end-to-end verification

**Goal:** Boot the stack, deploy the sample app, verify it works.

**Test checklist:**
- [ ] `docker compose up` completes without errors
- [ ] Frontend loads at http://localhost
- [ ] POST to /api/deployments with sample-app git URL returns 200
- [ ] Logs stream live in UI during build
- [ ] Status transitions: pending → building → deploying → running
- [ ] Deployed URL is accessible and returns HTML
- [ ] Logs viewable after build completes (from SQLite)
- [ ] /health returns 200

**Fix any issues found. Note them in completion notes.**

**Completion notes:**
- `docker compose up --build` now starts `registry`, `buildkit`, `sample-repo`, `railpack-seed`, `api`, `frontend`, and `caddy` without manual steps
- Verified `http://localhost` loads and `http://localhost/api/health` returns `200`
- Verified `POST /api/deployments` for the bundled sample repo returns `201` and that logs stream live during clone and build
- Fixed the slow and flaky first-run path by seeding a local registry-backed Railpack Node base image and injecting a temporary Railpack config for npm-based Node repos during build
- Fixed Caddy admin route registration by allowing the in-stack admin origin and sending the matching `Origin` header from the API
- Verified the bundled sample deployment now reaches `running`, the generated `/app-<id>/` URL returns the sample app HTML, and persisted logs remain accessible after the deployment completes
- Follow-up debugging confirmed third-party npm repos with stale lockfiles can still deploy by falling back from `npm ci` to `npm install --include=dev` inside the temporary Railpack config
- Reworked deployment ingress for hostname-based routes like `http://app-<id>.localhost/` so root-relative frontend assets resolve against the deployed app instead of the Brimble dashboard
- Removed the repeated quiet-build heartbeat lines from the user-visible log stream and widened the timeout window so long but healthy image export phases are tolerated
- Verified `https://github.com/kings0x/synod_frontend.git` now reaches `running` at `http://app-31e74c4a-9e56-4bd6-99bd-a7173af98147.localhost/` in about `522s`, and its live `/_next` CSS assets return `200` from the deployment host

---

## Bonus Phases (only if phases 1-10 are solid)

### Phase B1 — Redeploy / Rollback
**Status:** ⬜ Not started

Add `POST /deployments/:id/redeploy` — stops current container, starts new one from same image tag. Frontend gets a redeploy button on each DeployCard.

### Phase B2 — Build Cache
**Status:** 🟨 In progress

Partial progress on 2026-04-25:
- Added repo-aware npm/offline cache reuse, temporary `.dockerignore` trimming, and a stricter fallback path for stale npm lockfiles
- Added optional Docker Buildx wiring plus a Next.js standalone-packaging path in the deployment pipeline
- Added timestamped, color-coded deployment log rows in the frontend
- Stopped here because the environment cannot anonymously pull the Railpack frontend image needed for the faster Buildx export path, so the pipeline still falls back to Railpack CLI image export and remains well above the 5-minute target for large Next.js repos

### Phase B3 — Graceful Shutdown
**Status:** ⬜ Not started

On `docker stop` of the API container, drain active SSE connections gracefully and stop all running deployment containers cleanly.

---

## Phase 11 — Brimble Deploy + Feedback
**Status:** ⬜ Not started

**Goal:** Deploy something on Brimble and write honest, specific feedback. This is 10% of total scoring and an explicit point-loser if skipped or done lazily.

**Steps:**
1. Go to https://brimble.io and deploy anything — the sample-app, the frontend, a hello world. The app itself does not matter.
2. Note every bug, friction point, confusing UI element, and missing feature you encounter during the deploy.
3. Write a 2–3 paragraph honest critique. Be direct and specific — "the deploy logs didn't show until the build finished" beats "the UI was a bit slow."
4. Add to `README.md`:
   - Link to what you deployed on Brimble
   - The written feedback as its own section

**Stuck?** Reach out to [@pipe_dev](https://twitter.com/pipe_dev) on Twitter. Needing help is fine — but document whatever you got stuck on in the feedback write-up. That context is part of the feedback.

**Scoring note:** Empty feedback or "it worked great!" loses points. Specific, actionable criticism gains points. They want bug reports.

**Completion notes:**
<!-- Agent fills this in when done -->
