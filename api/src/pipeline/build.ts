import { access, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

import {
  PipelineFailure,
  classifyBuildFailure,
  wait,
} from './failures.js'
import type { SSEManager } from '../lib/sse.js'

const LOCAL_RAILPACK_CONFIG_FILE = '.brimble-railpack.json'
const BUILD_RETRY_DELAYS_MS = [3_000, 8_000]

const NODE_DEPLOY_VARIABLES = {
  CI: 'true',
  NODE_ENV: 'production',
  NPM_CONFIG_FUND: 'false',
  NPM_CONFIG_PRODUCTION: 'false',
  NPM_CONFIG_UPDATE_NOTIFIER: 'false',
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function writeNodeRailpackConfig(
  repoPath: string,
  builderImage: string,
  runtimeImage: string,
): Promise<string | null> {
  const hasPackageJson = await pathExists(join(repoPath, 'package.json'))
  const hasPackageLock = await pathExists(join(repoPath, 'package-lock.json'))

  if (!hasPackageJson || !hasPackageLock) {
    return null
  }

  const configPath = join(repoPath, LOCAL_RAILPACK_CONFIG_FILE)
  const config = {
    $schema: 'https://schema.railpack.com',
    caches: {
      'node-modules': {
        directory: '/app/node_modules/.cache',
        type: 'shared',
      },
      'npm-install': {
        directory: '/root/.npm',
        type: 'shared',
      },
    },
    deploy: {
      base: {
        step: 'runtime-local',
      },
      inputs: [
        {
          include: ['/usr/local'],
          step: 'install',
        },
        {
          include: ['/app/node_modules'],
          step: 'build',
        },
        {
          exclude: ['node_modules', '.yarn'],
          include: ['.'],
          step: 'build',
        },
      ],
      startCommand: 'npm run start',
      variables: NODE_DEPLOY_VARIABLES,
    },
    steps: {
      'runtime-local': {
        commands: [
          {
            cmd: "sh -c 'apt-get update && apt-get install -y libatomic1'",
            customName: 'install apt packages: libatomic1',
          },
        ],
        inputs: [
          {
            image: runtimeImage,
          },
        ],
      },
      install: {
        caches: ['npm-install'],
        commands: [
          {
            path: '/app/node_modules/.bin',
          },
          {
            cmd: 'mkdir -p /app/node_modules/.cache',
          },
          {
            dest: 'package-lock.json',
            src: 'package-lock.json',
          },
          {
            dest: 'package.json',
            src: 'package.json',
          },
          {
            cmd: 'npm ci',
          },
        ],
        inputs: [
          {
            image: builderImage,
          },
        ],
        variables: NODE_DEPLOY_VARIABLES,
      },
      build: {
        caches: ['node-modules'],
        inputs: [
          {
            step: 'install',
          },
          {
            include: ['.'],
            local: true,
          },
        ],
        secrets: ['*'],
      },
    },
  }

  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  return LOCAL_RAILPACK_CONFIG_FILE
}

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

export async function buildImage(
  deploymentId: string,
  repoPath: string,
  sse: SSEManager,
  buildkitHost: string,
  railpackBuilderImage: string | null,
  railpackRuntimeImage: string | null,
): Promise<string> {
  const imageTag = `brimble-${deploymentId}`
  await sse.broadcast(deploymentId, `Building image ${imageTag}`)
  const localConfigFile =
    railpackBuilderImage && railpackRuntimeImage
      ? await writeNodeRailpackConfig(repoPath, railpackBuilderImage, railpackRuntimeImage)
      : null

  if (localConfigFile) {
    await sse.broadcast(
      deploymentId,
      `Using local Railpack Node base images from ${railpackRuntimeImage}`,
    )
  }

  const buildArgs = ['build', '--name', imageTag, '--progress', 'plain']

  if (localConfigFile) {
    buildArgs.push('--config-file', localConfigFile)
  }

  buildArgs.push(repoPath)

  for (let attempt = 0; attempt <= BUILD_RETRY_DELAYS_MS.length; attempt += 1) {
    const outputLines: string[] = []

    if (attempt > 0) {
      await sse.broadcast(
        deploymentId,
        `Retrying image build (attempt ${attempt + 1} of ${BUILD_RETRY_DELAYS_MS.length + 1})`,
      )
    }

    const child = spawn(
      'railpack',
      buildArgs,
      {
        env: {
          ...process.env,
          BUILDKIT_HOST: buildkitHost,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )

    const stdoutPromise = streamProcessOutput(deploymentId, sse, child.stdout, outputLines)
    const stderrPromise = streamProcessOutput(deploymentId, sse, child.stderr, outputLines)

    const exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code) => resolve(code ?? 1))
    }).catch((error: unknown) => {
      throw new PipelineFailure(
        error instanceof Error
          ? `Railpack could not start: ${error.message}`
          : 'Railpack could not start. Inspect the deployment logs for more detail.',
        false,
      )
    })

    await Promise.all([stdoutPromise, stderrPromise])

    if (exitCode === 0) {
      return imageTag
    }

    const failure = classifyBuildFailure(exitCode, outputLines)
    const retryDelayMs = BUILD_RETRY_DELAYS_MS[attempt]

    if (!failure.retryable || retryDelayMs === undefined) {
      throw failure
    }

    await sse.broadcast(
      deploymentId,
      `Build attempt ${attempt + 1} failed due to a transient network issue. Retrying in ${retryDelayMs / 1000}s...`,
    )
    await wait(retryDelayMs)
  }

  throw new PipelineFailure(
    'Railpack exhausted all retries. Inspect the deployment logs for more detail.',
    false,
  )
}
