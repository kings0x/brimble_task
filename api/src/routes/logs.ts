import { Hono } from 'hono'
import { stream } from 'hono/streaming'

import type { Queries } from '../db/queries.js'
import type { SSEManager, SSEWriter } from '../lib/sse.js'
import type { DeploymentStatus, LogLine } from '../types.js'

interface LogsRouteDependencies {
  queries: Queries
  sse: SSEManager
}

const encoder = new TextEncoder()

function formatLogEvent(log: Pick<LogLine, 'line' | 'created_at'>): string {
  return `data: ${JSON.stringify({ line: log.line, ts: log.created_at })}\n\n`
}

function isCompleteStatus(status: DeploymentStatus): boolean {
  return status === 'running' || status === 'failed'
}

export function createLogsRouter({ queries, sse }: LogsRouteDependencies): Hono {
  const router = new Hono()

  router.get('/:id/logs', async (c) => {
    const deploymentId = c.req.param('id')
    const deployment = queries.getDeployment(deploymentId)

    if (!deployment) {
      return c.json({ error: 'Deployment not found.' }, 404)
    }

    c.header('Content-Type', 'text/event-stream')
    c.header('Cache-Control', 'no-cache')
    c.header('Connection', 'keep-alive')

    return stream(c, async (output) => {
      const storedLogs = queries.getLogsForDeployment(deploymentId)

      for (const log of storedLogs) {
        await output.write(encoder.encode(formatLogEvent(log)))
      }

      if (isCompleteStatus(deployment.status)) {
        await output.write(encoder.encode('event: done\ndata: {"done":true}\n\n'))
        output.close()
        return
      }

      await new Promise<void>((resolve) => {
        let closed = false

        const writer: SSEWriter = {
          async write(chunk) {
            await output.write(encoder.encode(chunk))
          },
          close() {
            if (closed) {
              return
            }

            closed = true
            output.close()
            resolve()
          },
        }

        output.onAbort(() => {
          sse.closeConnection(deploymentId)
          resolve()
        })

        sse.registerConnection(deploymentId, writer)
      })
    })
  })

  return router
}
