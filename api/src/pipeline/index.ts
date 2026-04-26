import { buildImage } from './build.js'
import { registerRoute } from './caddy.js'
import { cloneRepo } from './clone.js'
import { formatPipelineError } from './failures.js'
import { startContainer, type DockerRuntime } from './run.js'
import type { Queries } from '../db/queries.js'
import type { PortAllocator } from '../lib/ports.js'
import type { SSEManager } from '../lib/sse.js'
import type { AppConfig } from '../types.js'

export interface PipelineDependencies {
  config: AppConfig
  docker: DockerRuntime & {
    stopContainer(containerId: string): Promise<void>
    removeContainer(containerId: string): Promise<void>
  }
  ports: PortAllocator
  queries: Queries
  sse: SSEManager
}

function toErrorMessage(error: unknown): string {
  return formatPipelineError(error)
}

export function createPipeline(dependencies: PipelineDependencies) {
  const { config, docker, ports, queries, sse } = dependencies

  return {
    async runPipeline(deploymentId: string, gitUrl: string): Promise<void> {
      let allocatedPort: number | null = null
      let containerId: string | null = null

      try {
        queries.updateStatus(deploymentId, 'building')
        await sse.broadcast(deploymentId, 'Starting deployment pipeline')

        const repoPath = await cloneRepo(deploymentId, gitUrl, sse)
        await sse.broadcast(deploymentId, 'Repository cloned')

        const imageTag = await buildImage(
          deploymentId,
          gitUrl,
          repoPath,
          sse,
          config.deploymentImageRegistry,
          config.buildCacheRegistry,
          config.railpackFrontendImage,
          config.railpackBuilderImage,
          config.railpackRuntimeImage,
        )
        queries.updateDeploymentBuild(deploymentId, imageTag)
        queries.updateStatus(deploymentId, 'deploying')
        await sse.broadcast(deploymentId, `Image built: ${imageTag}`)

        const startedContainer = await startContainer(imageTag, ports, docker)
        containerId = startedContainer.containerId
        allocatedPort = startedContainer.port
        queries.updateDeploymentRun(deploymentId, startedContainer.port)
        await sse.broadcast(
          deploymentId,
          `Container started on host port ${startedContainer.port}`,
        )

        const url = await registerRoute(deploymentId, startedContainer.port, config)
        queries.updateDeploymentUrl(deploymentId, url)
        queries.updateStatus(deploymentId, 'running')
        await sse.broadcast(deploymentId, `Deployment live at ${url}`)
      } catch (error) {
        const message = toErrorMessage(error)

        if (containerId) {
          try {
            await docker.stopContainer(containerId)
            await docker.removeContainer(containerId)
          } catch {
            await sse.broadcast(
              deploymentId,
              `Cleanup warning: failed to remove container ${containerId}`,
            )
          }
        }

        if (allocatedPort !== null) {
          ports.releasePort(allocatedPort)
        }

        queries.updateStatus(deploymentId, 'failed')
        queries.setDeploymentError(deploymentId, message)
        await sse.broadcast(deploymentId, `ERROR: ${message}`)
      } finally {
        sse.closeConnection(deploymentId)
      }
    },
  }
}
