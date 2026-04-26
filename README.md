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
- `SSE` is a good fit for server-to-browser log streaming because it is more ideal than websockets since the browser/client is not sending us anything and it reconnects automatically.

## Sample App

The repo includes `sample-app/`, a tiny Express app intended as the default validation target.

To make end-to-end verification reliable, `docker compose up` now also prepares a local bare git repository from `sample-app/` and mounts it into the API container at `file:///sample-repos/sample-app.git`. The stack also seeds a local registry-backed Railpack Node base image, so the bundled sample deployment no longer depends on slow first-run pulls from GitHub Container Registry or a fresh `mise` download before the build can start. Public git URLs still work the same way, but the default evaluator path now stays inside the local stack as much as possible.

## What I Would Add Next

- Cleanup for cloned repository directories after successful builds.
- Stronger validation around allowed repository URLs and build output handling.
- Route removal and container lifecycle management for redeploys and rollbacks.
- Better empty, retry, and reconnect states in the frontend around long-running builds.
- Automated API and UI smoke tests around the core deployment flow.
- Background job with a bounded queue to process deployments efficiently

## Rough Time Spent

took two days to understand and plan out everything that was meant to be built 
and then it took 3days to build out the logic and the ui, took that long cause of fixes, polishing the ui, and optimizations


The Link to my brimble deploy: https://synodfrontend.brimble.app/

## Feedback 

Issue 1 — Deployment reported success but site never loaded
The build logs show the deployment completed successfully — Site running at https://synodfrontend.brimble.app — but visiting the URL returns a failed/blank page. The same repository deployed without any issues on Vercel, Render, and a self-hosted version. The only warning in the logs was this:
⚠ Warning: Next.js inferred your workspace root, but it may not be correct.
We detected multiple lockfiles and selected the directory of /app/package-lock.json 
as the root directory.
Detected additional lockfiles: /app/output/synodfrontend-itchy/package-lock.json
This warning did not fail the build — Next.js compiled successfully, TypeScript passed, all 10 static pages generated, and the build finished clean. The issue is on Brimble's serving/routing layer after the build, not in the build itself. Since three other platforms served the same repo with no problem, this points to a bug in how Brimble registers or proxies the site after a successful build.

Issue 2 — Build minutes wiped by a single deployment
The build logs show the entire deployment from queue to live took exactly 1 minute 32 seconds (21:37:05 → 21:38:37). Despite this, my entire 650 build minute balance was consumed by this single deployment and I am now completely locked out from creating new projects or redeploying. A 92-second build cannot cost 650 minutes. This is either a billing calculation bug or a quota that was never properly allocated to my account from the start.

Issue 3 — No "Copy all logs" button
The deployment log panel only allows copying one line at a time. There is no button to copy the entire log output at once. A download button exists but copy-all is missing. When debugging a failed deployment you need to share the full log with support or a teammate — copying line by line across 30+ entries is not practical. A single "Copy all" button alongside the existing download button would resolve this.

Issue 4 — Session expires after ~1 hour of inactivity despite valid tokens
The access token has a 48-hour lifetime and the refresh token is valid for 14 days, both correctly set with HttpOnly, Secure, and SameSite: Strict. Despite this, I get logged out after roughly 1 hour of inactivity. The tokens are still valid at the point of logout — the expiry is not coming from the token itself. The refresh token should be silently re-issuing a new access token in the background but it does not appear to be doing this, suggesting the frontend is either not triggering a refresh on inactivity or there is a server-side session invalidation that contradicts the token expiry values.