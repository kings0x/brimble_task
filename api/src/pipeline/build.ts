import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

import type { SSEManager } from '../lib/sse.js'

async function streamProcessOutput(
  deploymentId: string,
  sse: SSEManager,
  stream: NodeJS.ReadableStream | null,
): Promise<void> {
  if (!stream) {
    return
  }

  const linePromises: Array<Promise<unknown>> = []
  const reader = createInterface({ input: stream })

  reader.on('line', (line) => {
    if (!line.trim()) {
      return
    }

    linePromises.push(sse.broadcast(deploymentId, line))
  })

  await new Promise<void>((resolve) => {
    reader.on('close', () => resolve())
  })

  await Promise.allSettled(linePromises)
}

export async function buildImage(
  deploymentId: string,
  repoPath: string,
  sse: SSEManager,
  buildkitHost: string,
): Promise<string> {
  const imageTag = `brimble-${deploymentId}`
  await sse.broadcast(deploymentId, `Building image ${imageTag}`)

  const child = spawn('railpack', ['build', '--name', imageTag, '--progress', 'plain', repoPath], {
    env: {
      ...process.env,
      BUILDKIT_HOST: buildkitHost,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const stdoutPromise = streamProcessOutput(deploymentId, sse, child.stdout)
  const stderrPromise = streamProcessOutput(deploymentId, sse, child.stderr)

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code ?? 1))
  })

  await Promise.all([stdoutPromise, stderrPromise])

  if (exitCode !== 0) {
    throw new Error(`Railpack build failed with exit code ${exitCode}.`)
  }

  return imageTag
}
