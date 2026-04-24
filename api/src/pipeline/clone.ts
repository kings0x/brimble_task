import { mkdir, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import path from 'node:path'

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

export async function cloneRepo(
  deploymentId: string,
  gitUrl: string,
  sse: SSEManager,
): Promise<string> {
  const targetPath = path.join('/tmp', 'deployments', deploymentId)
  const targetRoot = path.dirname(targetPath)

  await rm(targetPath, { force: true, recursive: true })
  await mkdir(targetRoot, { recursive: true })
  await sse.broadcast(deploymentId, `Cloning repository: ${gitUrl}`)

  const child = spawn('git', ['clone', '--depth', '1', gitUrl, targetPath], {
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
    throw new Error(`git clone failed with exit code ${exitCode}.`)
  }

  return targetPath
}
