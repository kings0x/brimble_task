import { serve } from '@hono/node-server'
import { Hono } from 'hono'

import { createDatabaseClient } from './db/client.js'
import { runMigrations } from './db/migrations.js'
import { createQueries } from './db/queries.js'
import { runContainer, removeContainer, stopContainer } from './lib/docker.js'
import { createPortAllocator } from './lib/ports.js'
import { createSSEManager } from './lib/sse.js'
import { createPipeline } from './pipeline/index.js'
import { createDeploymentsRouter } from './routes/deployments.js'
import { createLogsRouter } from './routes/logs.js'
import { createProjectsRouter } from './routes/projects.js'
import type { AppConfig } from './types.js'

const INTERRUPTED_DEPLOYMENT_STATUSES = new Set(['pending', 'building', 'deploying'])

function readNumberEnv(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback
  }

  const parsed = Number(value)

  if (!Number.isFinite(parsed)) {
    throw new Error(`Expected a numeric environment variable but received "${value}".`)
  }

  return parsed
}

function readConfig(): AppConfig {
  return {
    port: readNumberEnv(process.env.PORT, 3000),
    dbPath: process.env.DB_PATH ?? './brimble.db',
    caddyAdminUrl: process.env.CADDY_ADMIN_URL ?? 'http://caddy:2019',
    deployBaseUrl: process.env.DEPLOY_BASE_URL ?? 'http://localhost',
    portRangeStart: readNumberEnv(process.env.PORT_RANGE_START, 4000),
    buildkitHost: process.env.BUILDKIT_HOST ?? 'docker-container://buildkit',
    deploymentImageRegistry:
      process.env.DEPLOY_IMAGE_REGISTRY ?? 'localhost:5000/brimble/deployments',
    buildCacheRegistry:
      process.env.BUILD_CACHE_REGISTRY ?? 'localhost:5000/brimble/build-cache',
    railpackFrontendImage: process.env.RAILPACK_FRONTEND_IMAGE || null,
    railpackBuilderImage: process.env.RAILPACK_BUILDER_IMAGE ?? null,
    railpackRuntimeImage: process.env.RAILPACK_RUNTIME_IMAGE ?? null,
  }
}

const config = readConfig()
const db = createDatabaseClient(config.dbPath)
runMigrations(db)
const queries = createQueries(db)

for (const deployment of queries.getAllDeployments()) {
  if (!INTERRUPTED_DEPLOYMENT_STATUSES.has(deployment.status)) {
    continue
  }

  const errorMessage =
    'Deployment was interrupted by an API restart before completion. Please redeploy.'

  queries.updateStatus(deployment.id, 'failed')
  queries.setDeploymentError(deployment.id, errorMessage)
  queries.insertLog(deployment.id, `ERROR: ${errorMessage}`)
}

const ports = createPortAllocator(config.portRangeStart)
const sse = createSSEManager(queries)
const pipeline = createPipeline({
  config,
  docker: {
    runContainer,
    stopContainer,
    removeContainer,
  },
  ports,
  queries,
  sse,
})

const app = new Hono()

app.get('/health', (c) =>
  c.json({
    ok: true,
    timestamp: Date.now(),
  }),
)

app.route(
  '/projects',
  createProjectsRouter({
    pipeline,
    queries,
  }),
)
app.route(
  '/deployments',
  createDeploymentsRouter({
    pipeline,
    queries,
  }),
)
app.route(
  '/deployments',
  createLogsRouter({
    queries,
    sse,
  }),
)

serve({
  fetch: app.fetch,
  port: config.port,
})

export type AppContext = {
  config: AppConfig
  queries: typeof queries
}

export { app, config, db, pipeline, ports, queries, sse }
