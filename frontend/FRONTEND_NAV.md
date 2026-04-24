# frontend/FRONTEND_NAV.md — Frontend Navigation Index

> Everything you need to find, understand, and work within the frontend.
> For root project navigation → see `../NAV.md`

---

## What the Frontend Is

A single-page React app built with Vite and TanStack. One route (`/`), one page.

The page does three things:
1. Lets a user submit a GitHub URL to deploy
2. Shows all deployments and their current status
3. Streams live build logs for any deployment

---

## File Map

```
frontend/
├── FRONTEND_NAV.md            ← you are here
├── Dockerfile                 ← builds Vite app, serves statically
├── package.json               ← dependencies
├── vite.config.ts             ← Vite config, dev proxy for /api
├── index.html                 ← HTML shell, mounts #root
└── src/
    ├── main.tsx               ← entry point
    ├── router.tsx             ← TanStack Router definition
    ├── types.ts               ← shared types
    ├── api/
    │   └── client.ts          ← ALL API calls
    ├── hooks/
    │   └── useLogStream.ts    ← SSE hook
    ├── components/
    │   ├── DeployForm.tsx     ← submission form
    │   ├── DeployList.tsx     ← deployments list
    │   ├── DeployCard.tsx     ← single deployment
    │   └── LogStream.tsx      ← log output panel
    └── routes/
        └── index.tsx          ← the one page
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

Base URL is `/api` — Caddy proxies this to the API service.

### `src/hooks/useLogStream.ts`
Manages an `EventSource` connection for a given `deploymentId`.

```typescript
function useLogStream(deploymentId: string | null): LogLine[]
```

- Opens `EventSource('/api/deployments/:id/logs')` when deploymentId is set
- Appends incoming lines to local state
- Cleans up connection on unmount or when deploymentId changes
- Returns array of `LogLine` objects

### `src/components/DeployForm.tsx`
Controlled input for a GitHub URL.
On submit: calls `client.createDeployment(gitUrl)`, then invalidates the `['deployments']` query.
Shows loading state while submitting.

### `src/components/DeployList.tsx`
Uses `useQuery` from TanStack Query:
```typescript
useQuery({
  queryKey: ['deployments'],
  queryFn: client.getDeployments,
  refetchInterval: 2000
})
```
Renders a `DeployCard` for each deployment. Handles loading + error states.

### `src/components/DeployCard.tsx`
Renders a single deployment row:
- `git_url` — truncated if long
- Status badge — colour coded by status value
- `image_tag` — shown after build
- `url` — clickable link when status is `running`
- Click to expand/collapse `LogStream` for this deployment

Status colours:
- `pending` → grey
- `building` → yellow / amber
- `deploying` → blue
- `running` → green
- `failed` → red

### `src/components/LogStream.tsx`
Accepts `deploymentId: string`. Uses `useLogStream(deploymentId)`.
Renders a scrollable `<pre>` or `<div>` of log lines.
Auto-scrolls to bottom when new lines arrive.
Monospace font. Dark background.

### `src/routes/index.tsx`
The one page. Layout:
```
[DeployForm]
──────────────────
[DeployList]
  [DeployCard]
    [LogStream] ← expands on click
  [DeployCard]
  ...
```

---

## Data Flow

```
User types GitHub URL
  → DeployForm calls client.createDeployment
  → TanStack Query invalidates ['deployments']
  → DeployList refetches, shows new deployment (status: pending)
  → User clicks deployment card
  → LogStream opens EventSource for that deploymentId
  → Log lines stream in as build runs
  → DeployList auto-refetches every 2s — status updates appear
  → When status = running, URL link appears on DeployCard
```

---

## Dependencies

| Package | Version | Purpose |
|---|---|---|
| `react` | 18 | UI |
| `react-dom` | 18 | DOM rendering |
| `@tanstack/react-router` | latest | Client-side routing |
| `@tanstack/react-query` | latest | Server state, polling |
| `vite` | latest | Build tool + dev server |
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
