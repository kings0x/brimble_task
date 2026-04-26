# frontend/FRONTEND_NAV.md — Frontend Navigation Index

> Everything you need to find, understand, and work within the frontend.
> For root project navigation -> see `../NAV.md`

---

## What the Frontend Is

A single-page React app built with Vite and TanStack. One route (`/`), one page.

The page does three things:
1. Lets a user submit a GitHub URL to deploy
2. Shows all deployments and their current status
3. Streams live build logs for any deployment

---

## File Map

```text
frontend/
├── FRONTEND_NAV.md              <- you are here
├── Dockerfile                   <- builds Vite app, serves statically
├── package.json                 <- dependencies
├── vite.config.ts               <- Vite config, dev proxy for /api
├── index.html                   <- HTML shell, mounts #root
└── src/
    ├── main.tsx                 <- entry point
    ├── router.tsx               <- TanStack Router definition
    ├── types.ts                 <- shared types
    ├── api/
    │   └── client.ts            <- ALL API calls
    ├── hooks/
    │   └── useLogStream.ts      <- SSE hook
    ├── components/
    │   ├── CreateModal.tsx      <- new project modal
    │   ├── DeployList.tsx       <- deployments list
    │   ├── DeployCard.tsx       <- single deployment row
    │   └── LogPanelOverlay.tsx  <- slide-up deployment logs
    └── routes/
        └── index.tsx            <- the one page
```

---

## File Details

### `src/main.tsx`
App entry point. Wraps the app in:
- `QueryClientProvider` (TanStack Query)
- `RouterProvider` (TanStack Router)

Nothing else lives here.

### `src/router.tsx`
Defines a single route at `/` pointing to `routes/index.tsx`.
Uses `createRouter` and `createRootRoute` from `@tanstack/react-router`.

### `src/types.ts`
All TypeScript types used across the frontend. Keep them here.

```typescript
type DeploymentStatus = 'pending' | 'building' | 'deploying' | 'running' | 'failed'

interface Deployment {
  id: string
  git_url: string
  status: DeploymentStatus
  image_tag: string | null
  port: number | null
  url: string | null
  error: string | null
  created_at: number
}

interface LogLine {
  line: string
  ts: number
}
```

### `src/api/client.ts`
**Rule: ALL fetch calls live here. No component ever calls `fetch()` directly.**

Exports:
```typescript
createDeployment(gitUrl: string): Promise<Deployment>
getDeployments(): Promise<Deployment[]>
getDeployment(id: string): Promise<Deployment>
```

Base URL is `/api` because Caddy proxies this to the API service.

### `src/hooks/useLogStream.ts`
Manages an `EventSource` connection for a given `deploymentId`.

```typescript
function useLogStream(deploymentId: string | null): LogLine[]
```

- Opens `EventSource('/api/deployments/:id/logs')` when `deploymentId` is set
- Appends incoming lines to local state
- Cleans up connection on unmount or when `deploymentId` changes
- Returns an array of `LogLine` objects

### `src/components/CreateModal.tsx`
Modal overlay opened by the topbar `+ Create` button.

- Collects a project name and GitHub URL
- Calls `client.createDeployment(gitUrl)`
- Invalidates the `['deployments']` query on success
- Hands the new deployment id back to the route so the log panel can open

### `src/components/DeployList.tsx`
Uses `useQuery` from TanStack Query:

```typescript
useQuery({
  queryKey: ['deployments'],
  queryFn: client.getDeployments,
  refetchInterval: (query) =>
    query.state.data?.some(isActiveDeployment) ? 2000 : false,
})
```

Renders a `DeployCard` for each deployment. Handles loading, error, empty, and
search-filtered states while preserving the auto-select behavior.

### `src/components/DeployCard.tsx`
Renders a single Brimble-style deployment row:
- truncated `git_url` with a copy shortcut
- status line and image tag
- pipeline/error summary text
- relative time plus host port
- 3-dot dropdown for visit/copy/log actions

Status colours:
- `pending` -> amber spinner
- `building` -> amber spinner
- `deploying` -> amber spinner
- `running` -> green
- `failed` -> red

### `src/components/LogPanelOverlay.tsx`
Accepts `deploymentId: string`. Uses `useLogStream(deploymentId)`.

- Renders a fixed slide-up log panel overlay instead of an inline expander
- Preserves the decorated-log tone detection and success/failure summary blocks
- Auto-scrolls to the bottom when new lines arrive
- Supports copy and download actions for the current log output

### `src/routes/index.tsx`
The one page. Layout:

```text
[Topbar]
[Tabbar]
[DeployList]
[CreateModal]
[LogPanelOverlay]
[DeleteConfirmModal]
```

This route owns:
- selected deployment state
- modal and overlay visibility
- redeploy and visit-site actions tied to the existing query data
- the visual-only delete confirmation flow

---

## Data Flow

```text
User opens CreateModal
  -> CreateModal calls client.createDeployment
  -> TanStack Query invalidates ['deployments']
  -> DeployList refetches, shows new deployment (status: pending)
  -> parent route opens LogPanelOverlay for the new deployment
  -> useLogStream subscribes to SSE output
  -> DeployList auto-refetches every 2s while active deployments exist
  -> Tabbar can redeploy the latest git_url or visit the first running URL
```

---

## Previous Structure

The old inline components were replaced by:
- `DeployForm.tsx` -> `CreateModal.tsx`
- `LogStream.tsx` -> `LogPanelOverlay.tsx`

The underlying API client, TanStack Query polling, and SSE hook stayed intact.

---

## Dependencies

| Package | Version | Purpose |
|---|---|---|
| `react` | 18 | UI |
| `react-dom` | 18 | DOM rendering |
| `@tanstack/react-router` | latest | Client-side routing |
| `@tanstack/react-query` | latest | Server state and polling |
| `vite` | latest | Build tool and dev server |
| `typescript` | latest | Type safety |
| `@types/react` | latest | React types |
| `@types/react-dom` | latest | React DOM types |

---

## Dev Proxy

In `vite.config.ts`, proxy `/api` to the API service so dev mode works without Caddy:

```typescript
server: {
  proxy: {
    '/api': {
      target: 'http://localhost:3000',
      rewrite: (path) => path.replace(/^\/api/, '')
    }
  }
}
```

---

## Docs

| Topic | URL |
|---|---|
| TanStack Router | https://tanstack.com/router/latest/docs/framework/react/overview |
| TanStack Query | https://tanstack.com/query/latest/docs/framework/react/overview |
| TanStack Query useQuery | https://tanstack.com/query/latest/docs/framework/react/reference/useQuery |
| Vite config | https://vitejs.dev/config/ |
| Vite dev proxy | https://vitejs.dev/config/server-options.html#server-proxy |
| EventSource API | https://developer.mozilla.org/en-US/docs/Web/API/EventSource |
