import type { Queries } from '../db/queries.js'
import type { LogLine } from '../types.js'

export interface SSEWriter {
  write(chunk: string): Promise<void>
  close(): void
}

export interface SSEManager {
  registerConnection(deploymentId: string, writer: SSEWriter): void
  broadcast(deploymentId: string, line: string): Promise<LogLine>
  closeConnection(deploymentId: string): void
  hasConnection(deploymentId: string): boolean
}

function formatSSELine(log: LogLine): string {
  return `data: ${JSON.stringify({ line: log.line, ts: log.created_at })}\n\n`
}

export function createSSEManager(queries: Queries): SSEManager {
  const connections = new Map<string, SSEWriter>()

  return {
    registerConnection(deploymentId, writer) {
      const previousWriter = connections.get(deploymentId)
      previousWriter?.close()
      connections.set(deploymentId, writer)
    },
    async broadcast(deploymentId, line) {
      const log = queries.insertLog(deploymentId, line)
      const writer = connections.get(deploymentId)

      if (!writer) {
        return log
      }

      try {
        await writer.write(formatSSELine(log))
      } catch {
        this.closeConnection(deploymentId)
      }

      return log
    },
    closeConnection(deploymentId) {
      const writer = connections.get(deploymentId)

      if (!writer) {
        return
      }

      writer.close()
      connections.delete(deploymentId)
    },
    hasConnection(deploymentId) {
      return connections.has(deploymentId)
    },
  }
}
