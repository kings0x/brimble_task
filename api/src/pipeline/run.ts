import type { PortAllocator } from '../lib/ports.js'

export interface DockerRuntime {
  runContainer(imageTag: string, port: number): Promise<string>
}

const MAX_PORT_BIND_ATTEMPTS = 20

function isPortConflictError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }

  return error.message.toLowerCase().includes('port is already allocated')
}

export async function startContainer(
  imageTag: string,
  ports: PortAllocator,
  docker: DockerRuntime,
): Promise<{ containerId: string; port: number }> {
  let lastError: unknown

  for (let attempt = 0; attempt < MAX_PORT_BIND_ATTEMPTS; attempt += 1) {
    const port = ports.allocatePort()

    try {
      const containerId = await docker.runContainer(imageTag, port)
      return { containerId, port }
    } catch (error) {
      lastError = error

      if (isPortConflictError(error)) {
        continue
      }

      ports.releasePort(port)
      throw error
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Container failed to start after exhausting available ports.')
}
