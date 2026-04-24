# AGENTS.md — Agent Rules and Git Conventions

> These rules apply to every agent working on this project.
> Follow them without exception. They exist to keep the repo clean,
> reviewable, and consistent across multiple sessions.

---

## Session Start Checklist

Every session, before writing any code:

1. Read `CLAUDE.md` — understand what we're building
2. Read `PHASES.md` — know what's done and what's next
3. Read the relevant `NAV.md`, `FRONTEND_NAV.md`, or `API_NAV.md` for the area you're working in
4. Check git status — understand current state of the repo
5. Pick up from the next incomplete phase in `PHASES.md`

---

## Session End Checklist

Before ending any session:

1. Mark completed phases in `PHASES.md` with the completion format
2. Commit all work using the commit conventions below
3. Leave no uncommitted changes unless explicitly told to hold off
4. If a phase is partially done, note exactly where you stopped in `PHASES.md`

---

## Commit Conventions

Every commit must follow this format exactly:

```
<type>(<scope>): <short description>

<body — what you did and why, 2-5 sentences>

Phase: <phase number and name>
```

### Types

| Type | When to use |
|---|---|
| `feat` | New functionality added |
| `fix` | Bug fixed |
| `chore` | Setup, config, tooling, deps |
| `refactor` | Code restructured, no behaviour change |
| `docs` | Documentation only |
| `test` | Tests added or changed |
| `style` | Formatting only, no logic change |

### Scopes

| Scope | Area |
|---|---|
| `api` | Anything in `/api` |
| `frontend` | Anything in `/frontend` |
| `pipeline` | Anything in `/api/src/pipeline` |
| `db` | Anything in `/api/src/db` |
| `caddy` | Caddyfile or caddy.ts |
| `docker` | Dockerfiles or docker-compose |
| `infra` | docker-compose, .env, root config |
| `docs` | CLAUDE.md, AGENTS.md, NAV.md, FRONTEND_NAV.md, API_NAV.md, PHASES.md, README |

### Examples

```
feat(db): add deployments and logs schema

Created migrations.ts to run CREATE TABLE on startup for both
deployments and logs tables. Added queries.ts with all prepared
statements. Nothing in routes touches raw SQL.

Phase: 1 — Database Foundation
```

```
feat(pipeline): implement railpack build step with SSE streaming

build.ts spawns railpack as a child process and pipes stdout/stderr
line by line to the SSE manager. Each line is also written to SQLite
so logs persist after the build completes.

Phase: 3 — Pipeline Core
```

```
chore(infra): add docker-compose with healthcheck and depends_on

API has a /health endpoint. Caddy uses depends_on with
condition: service_healthy so it never starts routing before
the API is ready. Docker socket mounted into API container.

Phase: 6 — Docker Compose Wiring
```

---

## One Commit Per Phase (Minimum)

- Each completed phase gets at least one commit
- If a phase has multiple distinct pieces (e.g. frontend + backend), split into two commits with the right scope
- Never batch multiple phases into one commit
- Never commit broken code — each commit should leave the project in a working or at least non-regressed state

---

## File Rules

### Never scatter SQL
All SQL prepared statements live in `api/src/db/queries.ts`. Routes and pipeline files call query functions, never raw SQL strings.

### Never scatter fetch calls
All API fetch calls live in `frontend/src/api/client.ts`. Components and hooks call client functions, never raw `fetch()`.

### Never scatter Docker CLI calls
All `docker run`, `docker stop`, `docker rm`, `docker inspect` calls live in `api/src/lib/docker.ts`. Pipeline files call docker functions, never raw `exec()`.

### Types are shared, not duplicated
Backend types live in `api/src/types.ts`. Frontend types live in `frontend/src/types.ts`. Never define the same shape in two files.

### No inline pipeline logic in routes
Routes receive requests and call pipeline functions. They do not contain build, clone, or container logic themselves.

---

## Code Style Rules

- TypeScript strict mode on everywhere
- No `any` types — use `unknown` and narrow, or define the type properly
- Async/await throughout — no raw Promise chains
- Error handling at the pipeline orchestrator level (`pipeline/index.ts`) — individual pipeline steps throw, the orchestrator catches and updates status to `failed`
- Every function that touches the DB goes through `queries.ts`
- Environment variables read once at startup in `index.ts`, passed down — never `process.env.X` scattered through the codebase

---

## What Good Looks Like

A reviewer opening this repo should be able to:

1. Run `docker compose up` and have it work
2. Open `CLAUDE.md` and understand the entire system in 5 minutes
3. Open `PHASES.md` and see exactly what was built in what order
4. Open any file and understand what it does from its name alone
5. Trace a deployment from `POST /deployments` to a live URL by reading `pipeline/index.ts`

---

## What to Do When Stuck

1. Check the relevant docs link in `CLAUDE.md` External Documentation table
2. Check the phase notes in `PHASES.md` for context on that area
3. Re-read `CLAUDE.md` architecture section — the answer is usually there
4. Do not guess at Caddy config, Railpack CLI flags, or Docker API — read the docs

---

## Prohibited Actions

- Do not install Kubernetes anything
- Do not add auth, sessions, or JWT
- Do not add a job queue (BullMQ, pg-boss, etc.)
- Do not replace SQLite with Postgres
- Do not rewrite the folder structure without updating all three navigation files: `NAV.md`, `FRONTEND_NAV.md`, and `API_NAV.md`
- Do not leave `TODO` comments without a corresponding note in `PHASES.md`
- Do not add dependencies without a clear reason noted in the commit body
