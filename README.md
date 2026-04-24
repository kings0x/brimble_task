# Brimble Task

This project is a mini self-hosted PaaS inspired by Brimble. A user submits a git-cloneable repository URL through a one-page UI, the API clones it, Railpack builds it into a container image, Docker starts the container, Caddy registers a live route for it, and the browser streams the build logs over Server-Sent Events while the deployment is happening.

## Run

1. Copy `.env.example` to `.env` if you want to override defaults.
2. Start the stack:

```bash
docker compose up --build
```

3. Open `http://localhost`.
4. Click `Deploy bundled sample app` for the deterministic local verification path, or paste any other public repository URL into the deploy form.
5. Watch the deployment logs stream in real time. When the deployment reaches `running`, open the generated `/app-<deployment-id>/` URL.

## Architecture

The browser talks only to Caddy on port `80`.

- `Caddy` proxies `/api/*` to the Hono API and forwards the frontend shell for normal browser traffic.
- `API` stores deployment state and logs in SQLite, runs the deployment pipeline, and exposes an SSE endpoint for live log streaming.
- `Railpack` builds repository contents into a runnable image without needing handwritten Dockerfiles for user apps.
- `Docker` runs the built image as a sibling container through the mounted host Docker socket.
- `Caddy Admin API` hot-adds `/app-<id>/` routes so new apps become reachable without restarting the proxy.

The main pipeline is:

```text
POST /api/deployments
  -> create pending deployment
  -> run pipeline asynchronously
  -> clone repo
  -> build image with Railpack
  -> run container on an allocated host port
  -> register a Caddy route
  -> persist status, URL, and logs all the way through
```

## Why This Stack

- `SQLite` keeps startup simple for `docker compose up` and avoids a second service race during a take-home exercise.
- `Hono` gives a small typed API surface and straightforward streaming support for SSE.
- `Railpack` is the key product requirement because it turns repos into images without custom app Dockerfiles.
- `Caddy` provides a clean reverse proxy plus a runtime admin API for dynamic route registration.
- `SSE` is a good fit for server-to-browser log streaming because it is simpler than WebSockets and reconnects automatically.

## Sample App

The repo includes `sample-app/`, a tiny Express app intended as the default validation target.

To make end-to-end verification reliable, `docker compose up` now also prepares a local bare git repository from `sample-app/` and mounts it into the API container at `file:///sample-repos/sample-app.git`. The stack also seeds a local registry-backed Railpack Node base image, so the bundled sample deployment no longer depends on slow first-run pulls from GitHub Container Registry or a fresh `mise` download before the build can start. Public git URLs still work the same way, but the default evaluator path now stays inside the local stack as much as possible.

## What I Would Add Next

- Cleanup for cloned repository directories after successful builds.
- Stronger validation around allowed repository URLs and build output handling.
- Route removal and container lifecycle management for redeploys and rollbacks.
- Better empty, retry, and reconnect states in the frontend around long-running builds.
- Automated API and UI smoke tests around the core deployment flow.

## Rough Time Spent

About one working session for the full build-out, including API, frontend, container wiring, and end-to-end verification work.
