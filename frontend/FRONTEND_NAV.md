# frontend/FRONTEND_NAV.md — Frontend Navigation Index

> Everything you need to find, understand, and work within the frontend.
> For root project navigation -> see `../NAV.md`

---

## What the Frontend Is

A single-page React app built with Vite and TanStack. One route (`/`) with two product views inside it:
- the workspace projects view
- the per-project detail view

The frontend now does four things:
1. Lets a user create a project with a name and GitHub URL
2. Shows all projects in the workspace
3. Shows project details, secrets placeholder state, and deployment history for the selected project
4. Streams live build logs for any deployment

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
    ├── types.ts                 <- shared project/deployment/log types
    ├── api/
    │   └── client.ts            <- ALL project/deployment API calls
    ├── hooks/
    │   └── useLogStream.ts      <- SSE hook
    ├── components/
    │   ├── CreateModal.tsx      <- create project + first deployment modal
    │   ├── DeployList.tsx       <- project-scoped deployments list
    │   ├── DeployCard.tsx       <- single deployment row
    │   └── LogPanelOverlay.tsx  <- slide-up deployment logs
    └── routes/
        └── index.tsx            <- workspace and project detail views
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

interface Project {
  id: string
  name: string
  git_url: string
  created_at: number
  updated_at: number
}

interface Deployment {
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

interface LogLine {
  line: string
  ts: number
}
```

### `src/api/client.ts`
**Rule: ALL fetch calls live here. No component ever calls `fetch()` directly.**

Exports:
```typescript
getProjects(): Promise<ProjectSummary[]>
getProject(id: string): Promise<Project>
getProjectDeployments(projectId: string): Promise<Deployment[]>
getDeployment(id: string): Promise<Deployment>
createProject(name: string, gitUrl: string): Promise<{ project, deployment }>
redeployProject(projectId: string): Promise<Deployment>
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
- Calls `client.createProject(name, gitUrl)`
- Invalidates `['projects']` and the new project's deployment queries on success
- Hands the new project id and first deployment id back to the route so the project page and log panel can open

### `src/components/DeployList.tsx`
Uses `useQuery` from TanStack Query:

```typescript
useQuery({
  queryKey: ['project-deployments', projectId],
  queryFn: () => client.getProjectDeployments(projectId),
  refetchInterval: (query) =>
    query.state.data?.some(isActiveDeployment) ? 2000 : false,
})
```

Renders a `DeployCard` for each deployment in the selected project. Handles
loading, error, empty, and search-filtered states while preserving the
auto-select behavior.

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
The one route. Layout is stateful:

```text
[Topbar]
[Workspace Projects Grid]
[or]
[Project Tabbar]
[Project Details | Secrets | DeployList]
[CreateModal]
[LogPanelOverlay]
```

This route owns:
- selected project state
- selected deployment state
- current project tab
- modal and overlay visibility
- workspace -> project navigation
- project-scoped redeploy and visit-site actions

---

## Data Flow

```text
User opens CreateModal
  -> CreateModal calls client.createProject
  -> TanStack Query invalidates ['projects']
  -> route selects the new project
  -> parent route opens LogPanelOverlay for the new project's first deployment
  -> useLogStream subscribes to SSE output
  -> project DeployList auto-refetches every 2s while active deployments exist
  -> Project tabbar can redeploy the same project or visit its latest running URL
```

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
