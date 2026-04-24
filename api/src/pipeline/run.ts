import type { PortAllocator } from '../lib/ports.js'

export interface DockerRuntime {
  runContainer(imageTag: string, port: number): Promise<string>
}

export async function startContainer(
  imageTag: string,
  ports: PortAllocator,
  docker: DockerRuntime,
): Promise<{ containerId: string; port: number }> {
  const port = ports.allocatePort()

  try {
    const containerId = await docker.runContainer(imageTag, port)
    return { containerId, port }
  } catch (error) {
    ports.releasePort(port)
    throw error
  }
}
