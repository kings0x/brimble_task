import { mkdir, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import path from 'node:path'

import {
  PipelineFailure,
  classifyCloneFailure,
  wait,
} from './failures.js'
import type { SSEManager } from '../lib/sse.js'

const CLONE_RETRY_DELAYS_MS = [2_000, 5_000]

async function streamProcessOutput(
  deploymentId: string,
  sse: SSEManager,
  stream: NodeJS.ReadableStream | null,
  outputLines: string[],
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

    outputLines.push(line)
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

  await mkdir(targetRoot, { recursive: true })
  await sse.broadcast(deploymentId, `Cloning repository: ${gitUrl}`)

  for (let attempt = 0; attempt <= CLONE_RETRY_DELAYS_MS.length; attempt += 1) {
    const outputLines: string[] = []

    await rm(targetPath, { force: true, recursive: true })

    if (attempt > 0) {
      await sse.broadcast(
        deploymentId,
        `Retrying repository clone (attempt ${attempt + 1} of ${CLONE_RETRY_DELAYS_MS.length + 1})`,
      )
    }

    const child = spawn('git', ['clone', '--depth', '1', gitUrl, targetPath], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const stdoutPromise = streamProcessOutput(deploymentId, sse, child.stdout, outputLines)
    const stderrPromise = streamProcessOutput(deploymentId, sse, child.stderr, outputLines)

    const exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code) => resolve(code ?? 1))
    }).catch((error: unknown) => {
      throw new PipelineFailure(
        error instanceof Error
          ? `Repository clone could not start: ${error.message}`
          : 'Repository clone could not start. Inspect the deployment logs for more detail.',
        false,
      )
    })

    await Promise.all([stdoutPromise, stderrPromise])

    if (exitCode === 0) {
      return targetPath
    }

    const failure = classifyCloneFailure(exitCode, outputLines)
    const retryDelayMs = CLONE_RETRY_DELAYS_MS[attempt]

    if (!failure.retryable || retryDelayMs === undefined) {
      throw failure
    }

    await sse.broadcast(
      deploymentId,
      `Clone attempt ${attempt + 1} failed due to a transient network issue. Retrying in ${retryDelayMs / 1000}s...`,
    )
    await wait(retryDelayMs)
  }

  throw new PipelineFailure(
    'Repository clone exhausted all retries. Inspect the deployment logs for more detail.',
    false,
  )
}
