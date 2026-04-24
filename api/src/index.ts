import { serve } from '@hono/node-server'
import { Hono } from 'hono'

import { createDatabaseClient } from './db/client.js'
import { runMigrations } from './db/migrations.js'
import { createQueries } from './db/queries.js'
import { createDeploymentsRouter } from './routes/deployments.js'
import { createLogsRouter } from './routes/logs.js'
import type { AppConfig } from './types.js'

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
  }
}

const config = readConfig()
const db = createDatabaseClient(config.dbPath)
runMigrations(db)
const queries = createQueries(db)

const app = new Hono()

app.get('/health', (c) =>
  c.json({
    ok: true,
    timestamp: Date.now(),
  }),
)

app.route('/deployments', createDeploymentsRouter())
app.route('/deployments', createLogsRouter())

serve({
  fetch: app.fetch,
  port: config.port,
})

export type AppContext = {
  config: AppConfig
  queries: typeof queries
}

export { app, config, db, queries }
