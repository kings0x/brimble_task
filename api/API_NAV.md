# api/API_NAV.md — API Navigation Index

> Everything you need to find, understand, and work within the API.
> For root project navigation → see `../NAV.md`

---

## What the API Is

A TypeScript HTTP server built with Hono. It does four things:

1. Receives deployment requests from the frontend
2. Persists projects, their deployments, and build logs in SQLite
3. Orchestrates the full build pipeline (clone → build → run → route)
4. Streams live build logs to the frontend over SSE

---

## File Map

```
api/
├── API_NAV.md                    ← you are here
├── Dockerfile                    ← Node 20 alpine, installs railpack + git
├── package.json                  ← dependencies
├── tsconfig.json                 ← TypeScript strict config
└── src/
    ├── index.ts                  ← server entry point
    ├── types.ts                  ← shared project/deployment/log types
    ├── db/
    │   ├── client.ts             ← SQLite connection
    │   ├── migrations.ts         ← schema creation
    │   └── queries.ts            ← ALL SQL statements
    ├── routes/
    │   ├── projects.ts           ← project create/list/detail/redeploy endpoints
    │   ├── deployments.ts        ← deployment detail endpoint
    │   └── logs.ts               ← SSE log streaming endpoint
    ├── pipeline/
    │   ├── index.ts              ← pipeline orchestrator
    │   ├── clone.ts              ← git clone step
    │   ├── build.ts              ← railpack build step
    │   ├── run.ts                ← docker run step
    │   └── caddy.ts              ← caddy route registration step
    └── lib/
        ├── docker.ts             ← Docker CLI wrapper
        ├── sse.ts                ← SSE connection manager
        └── ports.ts              ← port allocator
```

---

## File Details

### `src/index.ts`
Hono app entry point. Responsibilities:
- Create Hono app instance
- Run DB migrations on startup (import and call `runMigrations()`)
- Mount routes: `app.route('/deployments', deploymentsRouter)`
- Mount routes: `app.route('/deployments', logsRouter)`
- Add `GET /health` → `{ ok: true, timestamp: Date.now() }`
- Start server on `process.env.PORT ?? 3000`

All env vars are read here and passed down or set as module-level constants. Never use `process.env.X` scattered through the codebase.

### `src/types.ts`
All TypeScript types shared across the API. Nothing defines its own inline types.

```typescript
export interface Project {
  id: string
  name: string
  git_url: string
  created_at: number
  updated_at: number
}

export type DeploymentStatus =
  | 'pending'
  | 'building'
  | 'deploying'
  | 'running'
  | 'failed'

export interface Deployment {
  id: string
  project_id: string
  git_url: string
  status: DeploymentStatus
  image_tag: string | null
  port: number | null
  url: string | null
  error: string | null
  created_at: number
}

export interface LogLine {
  deployment_id: string
  line: string
  created_at: number
}
```

---

## Database Layer (`src/db/`)

### `src/db/client.ts`
Opens a single SQLite connection. Exports the `db` instance.

```typescript
import Database from 'better-sqlite3'

const DB_PATH = process.env.DB_PATH ?? './brimble.db'
export const db = new Database(DB_PATH)
db.pragma('journal_mode = WAL')  // better concurrent read performance
```

WAL mode is important — it allows reads while a write is happening, which matters because the pipeline writes logs while routes are reading them. Foreign keys are also enabled so project deletes cascade safely through deployments and logs.

### `src/db/migrations.ts`
Runs `CREATE TABLE IF NOT EXISTS` for both tables on startup. Called once from `index.ts`.

The migrations create the project-first schema and reset the old deployment-only schema if it is still present from earlier local sessions.

Tables:
```sql
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  git_url     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deployments (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL,
  git_url     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending',
  image_tag   TEXT,
  port        INTEGER,
  url         TEXT,
  error       TEXT,
  created_at  INTEGER NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS logs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  deployment_id  TEXT NOT NULL,
  line           TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
```

### `src/db/queries.ts`
**Rule: ALL SQL lives here. Routes and pipeline files never write SQL strings.**

Exports (all as functions, using `better-sqlite3` prepared statements):

```typescript
// Projects
createProject(project: CreateProjectInput): Project
getProject(id: string): Project | undefined
getAllProjects(): ProjectSummary[]

// Deployments
createDeployment(deployment: CreateDeploymentInput): Deployment
getDeployment(id: string): Deployment | undefined
getDeploymentsForProject(projectId: string): Deployment[]
updateStatus(id: string, status: DeploymentStatus): void
updateDeploymentBuild(id: string, imageTag: string): void
updateDeploymentRun(id: string, port: number): void
updateDeploymentUrl(id: string, url: string): void
setDeploymentError(id: string, error: string): void

// Logs
insertLog(deploymentId: string, line: string): void
getLogsForDeployment(deploymentId: string): LogLine[]
```

Use `db.prepare(...).run(...)` for writes, `db.prepare(...).get(...)` for single reads, `db.prepare(...).all(...)` for list reads.

**Docs:** https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md

---

## Routes (`src/routes/`)

### `src/routes/projects.ts`
Project-first endpoints:

**`POST /projects`**
- Body: `{ name: string, gitUrl: string }`
- Creates the project row and its first deployment row together
- Fires `runPipeline(deployment.id, gitUrl)` without awaiting it
- Returns both the created project and deployment

**`GET /projects`**
- Returns workspace project summaries ordered by `updated_at DESC`
- Each summary includes deployment count plus latest deployment status/url/error

**`GET /projects/:id`**
- Returns the project record

**`GET /projects/:id/deployments`**
- Returns only that project's deployment history

**`POST /projects/:id/redeploy`**
- Creates a new deployment for the same project using the saved `git_url`
- Fires the pipeline for the new deployment

### `src/routes/deployments.ts`
Single endpoint:

**`GET /deployments/:id`**
- Call `queries.getDeployment(id)`
- Return `404` if undefined
- Return `200` with deployment object

### `src/routes/logs.ts`
**`GET /deployments/:id/logs`** — SSE endpoint

Two cases:

**Build already complete (status is `running` or `failed`):**
- Fetch logs from `queries.getLogsForDeployment(id)`
- Stream them all as SSE events then close connection
- Send a final `event: done` message

**Build in progress (status is `pending`, `building`, or `deploying`):**
- Set SSE headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`
- Register connection in `sse.registerConnection(id, writer)`
- Keep connection open
- On client disconnect: call `sse.closeConnection(id)`

SSE event format:
```
data: {"line":"Step 1: Cloning repo...","ts":1234567890}\n\n
```

**Docs:** https://hono.dev/docs/helpers/streaming

---

## Pipeline (`src/pipeline/`)

### `src/pipeline/index.ts`
The orchestrator. This is the most important file in the API.

```typescript
export async function runPipeline(deploymentId: string, gitUrl: string): Promise<void>
```

Sequence with status transitions:
```
1. queries.updateStatus(id, 'building')
   sse.broadcast(id, 'Starting deployment pipeline')

2. const repoPath = await cloneRepo(deploymentId, gitUrl)
   sse.broadcast(id, 'Repository cloned')

3. const imageTag = await buildImage(deploymentId, repoPath)
   queries.updateDeploymentBuild(id, imageTag)
   queries.updateStatus(id, 'deploying')
   sse.broadcast(id, 'Image built: ' + imageTag)

4. const { containerId, port } = await startContainer(deploymentId, imageTag)
   queries.updateDeploymentRun(id, port, containerId)
   sse.broadcast(id, 'Container started on port ' + port)

5. const url = await registerCaddyRoute(deploymentId, port)
   queries.updateDeploymentUrl(id, url)
   queries.updateStatus(id, 'running')
   sse.broadcast(id, 'Deployment live at ' + url)
   sse.closeConnection(id)

CATCH any error:
   queries.updateStatus(id, 'failed')
   queries.setDeploymentError(id, error.message)
   sse.broadcast(id, 'ERROR: ' + error.message)
   sse.closeConnection(id)
```

### `src/pipeline/clone.ts`
```typescript
export async function cloneRepo(deploymentId: string, gitUrl: string): Promise<string>
```
- Target path: `/tmp/deployments/${deploymentId}`
- Run: `git clone <gitUrl> <targetPath>`
- Use `child_process.exec` wrapped in Promise
- Stream git output to `sse.broadcast(deploymentId, line)` line by line
- Throw on non-zero exit code
- Return `targetPath`

### `src/pipeline/build.ts`
```typescript
export async function buildImage(deploymentId: string, repoPath: string): Promise<string>
```
- imageTag = `brimble-${deploymentId}`
- Run: `railpack build <repoPath> --tag <imageTag>`
- Use `child_process.spawn` (not exec — need streaming stdout)
- Pipe each stdout/stderr line to `sse.broadcast(deploymentId, line)`
- Throw on non-zero exit code
- Return `imageTag`

**Why spawn not exec:** `exec` buffers all output until completion. `spawn` gives you stdout as a stream — essential for live log streaming.

### `src/pipeline/run.ts`
```typescript
export async function startContainer(
  deploymentId: string,
  imageTag: string
): Promise<{ containerId: string, port: number }>
```
- Call `ports.allocatePort()` to get a free port
- Call `docker.runContainer(imageTag, port)` → returns containerId
- Return `{ containerId, port }`

### `src/pipeline/caddy.ts`
```typescript
export async function registerCaddyRoute(deploymentId: string, port: number): Promise<string>
```
- POST to `${CADDY_ADMIN_URL}/config/apps/http/servers/srv0/routes`
- Route config:
```json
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
- Return public URL: `${DEPLOY_BASE_URL}/app-${deploymentId}`

**Important:** `host.docker.internal` resolves to the host machine from inside a container. This is how Caddy (running in Docker) reaches the container ports (running on the host's Docker daemon via socket mount).

**Linux warning:** `host.docker.internal` is NOT automatically resolved on Linux (it works out of the box on Mac/Windows Docker Desktop only). To fix this, both the `caddy` and `api` services in `docker-compose.yml` must include:

```yaml
extra_hosts:
  - "host.docker.internal:host-gateway"
```

Without this, Caddy will fail to reach deployed containers on any Linux machine — including the evaluator's laptop if they run Linux.

**Docs:** https://caddyserver.com/docs/api

---

## Lib Utilities (`src/lib/`)

### `src/lib/docker.ts`
**Rule: ALL Docker CLI calls live here. Nothing else calls `exec('docker ...')`.**

```typescript
export async function runContainer(imageTag: string, port: number): Promise<string>
// docker run -d -p <port>:3000 <imageTag>
// returns containerId (trimmed stdout)

export async function stopContainer(containerId: string): Promise<void>
// docker stop <containerId>

export async function removeContainer(containerId: string): Promise<void>
// docker rm <containerId>

export async function getContainerStatus(containerId: string): Promise<string>
// docker inspect --format='{{.State.Status}}' <containerId>
// returns: running | exited | dead | etc
```

All use `child_process.exec` wrapped in Promises. All throw on non-zero exit.

**Note on container port:** The sample app and most Node apps listen on 3000. When running user containers, map host `<allocatedPort>` → container `3000`. For apps that use `PORT` env var, pass `-e PORT=3000` too.

### `src/lib/sse.ts`
Manages all active SSE connections. Connects the pipeline to the browser.

```typescript
// Register a new SSE writer for a deployment
export function registerConnection(deploymentId: string, writer: SSEWriter): void

// Broadcast a log line to connected browser AND write to SQLite
export function broadcast(deploymentId: string, line: string): void

// Close and remove the SSE connection
export function closeConnection(deploymentId: string): void

// Check if there's an active connection
export function hasConnection(deploymentId: string): boolean
```

Internal state: `Map<string, SSEWriter>` — deploymentId → writer.

`broadcast()` does two things every time:
1. Push to active SSE writer if one exists: `writer.write('data: ...\n\n')`
2. Write to SQLite: `queries.insertLog(deploymentId, line)`

This dual-write is what makes logs both live AND persistent.

### `src/lib/ports.ts`
Simple in-memory port allocator.

```typescript
export function allocatePort(): number
// Returns next available port starting from PORT_RANGE_START (default 4000)
// Tracks used ports in a Set
// Throws if no ports available (shouldn't happen in this task)

export function releasePort(port: number): void
// Marks port as available again (for stop/redeploy bonus phase)
```

Internal state: `Set<number>` of used ports, counter starting at `PORT_RANGE_START`.

---

## Dependencies

| Package | Purpose |
|---|---|
| `hono` | HTTP server framework |
| `better-sqlite3` | SQLite driver (sync API, simpler than async drivers) |
| `uuid` | Generate deployment IDs |
| `tsx` | Run TypeScript directly (no compile step in dev) |
| `typescript` | Type checking |
| `@types/better-sqlite3` | Types for better-sqlite3 |
| `@types/uuid` | Types for uuid |
| `@types/node` | Node.js built-in types |

---

## Environment Variables

Read in `src/index.ts`, used throughout:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | API listen port |
| `DB_PATH` | `./brimble.db` | SQLite file location |
| `CADDY_ADMIN_URL` | `http://caddy:2019` | Caddy admin API base URL |
| `DEPLOY_BASE_URL` | `http://localhost` | Base URL for generated deployment URLs |
| `PORT_RANGE_START` | `4000` | First port allocated to containers |

---

## Error Handling Pattern

Individual pipeline steps **throw** on failure. The orchestrator (`pipeline/index.ts`) **catches** everything and:
1. Updates status to `failed`
2. Writes the error message to the `error` column
3. Broadcasts the error to SSE
4. Closes the SSE connection

Routes should return structured error responses:
```typescript
return c.json({ error: 'Deployment not found' }, 404)
```

---

## Docs

| Topic | URL |
|---|---|
| Hono | https://hono.dev/docs/ |
| Hono routing | https://hono.dev/docs/api/routing |
| Hono SSE streaming | https://hono.dev/docs/helpers/streaming |
| better-sqlite3 | https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md |
| Railpack CLI | https://railpack.com/docs/cli |
| Railpack build flags | https://railpack.com/docs/cli#build |
| Caddy Admin API | https://caddyserver.com/docs/api |
| Caddy reverse_proxy handler | https://caddyserver.com/docs/json/apps/http/servers/routes/handle/reverse_proxy/ |
| Node child_process spawn | https://nodejs.org/api/child_process.html#childprocessspawncommand-args-options |
| Node child_process exec | https://nodejs.org/api/child_process.html#childprocessexeccommand-options-callback |
| Docker Engine API | https://docs.docker.com/engine/api/v1.43/ |
| Docker socket | https://docs.docker.com/engine/reference/commandline/dockerd/#daemon-socket-option |
