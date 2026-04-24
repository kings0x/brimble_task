import { access, readFile, writeFile } from 'node:fs/promises'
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
const BUILD_OUTPUT_WARNING_MS = 20_000
const BUILD_OUTPUT_TIMEOUT_MS = 180_000
const NPM_INSTALL_COMMAND =
  'sh -c \'npm ci --include=dev || (echo "npm ci failed because package-lock.json is out of sync; retrying with npm install" && npm install --include=dev)\''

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

interface NodePackageManifest {
  scripts?: Record<string, string>
}

async function readNodePackageManifest(
  repoPath: string,
): Promise<NodePackageManifest | null> {
  try {
    const packageJson = await readFile(join(repoPath, 'package.json'), 'utf8')
    return JSON.parse(packageJson) as NodePackageManifest
  } catch {
    return null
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

  const manifest = await readNodePackageManifest(repoPath)
  const hasBuildScript = Boolean(manifest?.scripts?.build?.trim())
  const startCommand = manifest?.scripts?.start?.trim() ? 'npm run start' : 'node .'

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
      startCommand,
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
            cmd: NPM_INSTALL_COMMAND,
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
        commands: hasBuildScript
          ? [
              {
                path: '/app/node_modules/.bin',
              },
              {
                cmd: 'npm run build',
              },
            ]
          : [],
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
  onLine: () => void,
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

    onLine()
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
    let lastOutputAt = Date.now()
    let timeoutFailure: PipelineFailure | null = null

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

    const outputWatcher = setInterval(() => {
      const quietMs = Date.now() - lastOutputAt

      if (quietMs >= BUILD_OUTPUT_TIMEOUT_MS && !timeoutFailure) {
        timeoutFailure = new PipelineFailure(
          'Build stopped producing output for 180 seconds and was canceled. This usually means dependency installation or registry access is stalled.',
          true,
        )
        child.kill('SIGTERM')
        return
      }

      if (
        quietMs >= BUILD_OUTPUT_WARNING_MS &&
        quietMs % BUILD_OUTPUT_WARNING_MS < 1_000
      ) {
        void sse.broadcast(
          deploymentId,
          `Build still running with no new output for ${Math.floor(quietMs / 1000)}s...`,
        )
      }
    }, 1_000)

    const markOutput = () => {
      lastOutputAt = Date.now()
    }

    const stdoutPromise = streamProcessOutput(
      deploymentId,
      sse,
      child.stdout,
      outputLines,
      markOutput,
    )
    const stderrPromise = streamProcessOutput(
      deploymentId,
      sse,
      child.stderr,
      outputLines,
      markOutput,
    )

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
    clearInterval(outputWatcher)

    if (timeoutFailure) {
      const retryDelayMs = BUILD_RETRY_DELAYS_MS[attempt]

      if (retryDelayMs === undefined) {
        throw timeoutFailure
      }

      await sse.broadcast(
        deploymentId,
        `Build attempt ${attempt + 1} stalled. Retrying in ${retryDelayMs / 1000}s...`,
      )
      await wait(retryDelayMs)
      continue
    }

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
