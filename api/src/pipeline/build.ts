import { constants } from 'node:fs'
import { access, readFile, rename, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { join } from 'node:path'

import {
  PipelineFailure,
  classifyBuildFailure,
  wait,
} from './failures.js'
import {
  getBuildxVersion,
  streamDockerCommand,
} from '../lib/docker.js'
import type { SSEManager } from '../lib/sse.js'

const LOCAL_RAILPACK_CONFIG_FILE = '.brimble-railpack.json'
const LOCAL_RAILPACK_PLAN_FILE = '.brimble-railpack-plan.json'
const LOCAL_RAILPACK_INFO_FILE = '.brimble-railpack-info.json'
const LOCAL_DOCKERIGNORE_FILE = '.dockerignore'
const BUILD_RETRY_DELAYS_MS = [3_000, 8_000]
const BUILD_OUTPUT_TIMEOUT_MS = 600_000
const RAILPACK_FRONTEND_FALLBACK = 'ghcr.io/railwayapp/railpack:railpack-frontend'
const DOCKERIGNORE_APPENDIX = [
  '.git',
  '.git/**',
  'node_modules',
  '.next/cache',
  '.turbo',
  'coverage',
]
const NPM_INSTALL_COMMAND =
  'sh -c \'npm ci --include=dev --prefer-offline || (echo "npm ci failed because package-lock.json is out of sync; retrying with npm install" && npm install --include=dev --prefer-offline)\''

const NODE_DEPLOY_VARIABLES = {
  CI: 'true',
  NEXT_TELEMETRY_DISABLED: '1',
  NODE_ENV: 'production',
  NPM_CONFIG_AUDIT: 'false',
  NPM_CONFIG_FUND: 'false',
  NPM_CONFIG_PRODUCTION: 'false',
  NPM_CONFIG_UPDATE_NOTIFIER: 'false',
}

let buildxFrontendAvailable: boolean | null = null

interface NodePackageManifest {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  scripts?: Record<string, string>
  type?: string
}

interface StreamedCommandResult {
  exitCode: number
  outputLines: string[]
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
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

async function collectExistingPaths(
  repoPath: string,
  candidates: string[],
): Promise<string[]> {
  const includedPaths: string[] = []

  for (const candidate of candidates) {
    if (await pathExists(join(repoPath, candidate))) {
      includedPaths.push(candidate)
    }
  }

  return includedPaths
}

function isNextProject(manifest: NodePackageManifest | null): boolean {
  if (!manifest) {
    return false
  }

  const dependencyNames = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ])

  if (dependencyNames.has('next')) {
    return true
  }

  const buildScript = manifest.scripts?.build?.toLowerCase() ?? ''
  const startScript = manifest.scripts?.start?.toLowerCase() ?? ''

  return buildScript.includes('next build') || startScript.includes('next start')
}

async function getOptimizedDeployInputs(
  repoPath: string,
  manifest: NodePackageManifest | null,
): Promise<Array<Record<string, unknown>>> {
  if (isNextProject(manifest)) {
    const include = [
      'node_modules',
      '.next',
      ...await collectExistingPaths(repoPath, [
        'public',
        'package.json',
        'package-lock.json',
        'next.config.js',
        'next.config.mjs',
        'next.config.ts',
        'server.js',
        'server.mjs',
      ]),
    ]

    return [
      {
        step: 'build',
        include,
      },
    ]
  }

  return [
    {
      step: 'build',
      include: ['node_modules'],
    },
    {
      step: 'build',
      include: ['.'],
      exclude: ['node_modules', '.git', '.yarn', '.next/cache', '.turbo', 'coverage'],
    },
  ]
}

async function findExistingNextConfigFile(repoPath: string): Promise<string | null> {
  const candidates = [
    'next.config.ts',
    'next.config.mjs',
    'next.config.js',
    'next.config.cjs',
  ]

  for (const candidate of candidates) {
    if (await pathExists(join(repoPath, candidate))) {
      return candidate
    }
  }

  return null
}

async function enableNextStandaloneConfig(
  repoPath: string,
  manifest: NodePackageManifest | null,
): Promise<boolean> {
  if (!isNextProject(manifest)) {
    return false
  }

  const existingConfig = await findExistingNextConfigFile(repoPath)

  if (!existingConfig) {
    await writeFile(
      join(repoPath, 'next.config.mjs'),
      'export default { output: \'standalone\' }\n',
      'utf8',
    )
    return true
  }

  const extension = existingConfig.split('.').pop()

  if (!extension) {
    return false
  }

  const isModuleWrapper =
    extension === 'ts' ||
    extension === 'mjs' ||
    (extension === 'js' && manifest?.type === 'module')

  const baseConfigName = `.brimble.next.config.base.${extension}`
  const existingPath = join(repoPath, existingConfig)
  const basePath = join(repoPath, baseConfigName)
  const importPath =
    extension === 'ts'
      ? './.brimble.next.config.base'
      : `./${baseConfigName}`

  await rename(existingPath, basePath)

  const wrapper = isModuleWrapper
    ? extension === 'ts'
      ? [
          `import baseConfig from '${importPath}'`,
          '',
          'type ConfigFactory = (...args: Array<unknown>) => unknown | Promise<unknown>',
          '',
          'const withStandalone = async (...args: Array<unknown>) => {',
          '  const resolved = typeof baseConfig === "function"',
          '    ? await (baseConfig as ConfigFactory)(...args)',
          '    : baseConfig',
          '',
          '  return {',
          '    ...(resolved as Record<string, unknown>),',
          '    output: "standalone",',
          '  }',
          '}',
          '',
          'export default withStandalone',
        ].join('\n')
      : [
          `import baseConfig from '${importPath}'`,
          '',
          'const withStandalone = async (...args) => {',
          '  const resolved = typeof baseConfig === "function"',
          '    ? await baseConfig(...args)',
          '    : baseConfig',
          '',
          '  return {',
          '    ...resolved,',
          '    output: "standalone",',
          '  }',
          '}',
          '',
          'export default withStandalone',
        ].join('\n')
    : [
        `const baseConfig = require('${importPath}')`,
        '',
        'module.exports = async (...args) => {',
        '  const resolved = typeof baseConfig === "function"',
        '    ? await baseConfig(...args)',
        '    : baseConfig',
        '',
        '  return {',
        '    ...resolved,',
        '    output: "standalone",',
        '  }',
        '}',
      ].join('\n')

  await writeFile(existingPath, `${wrapper}\n`, 'utf8')

  return true
}

async function ensureBuildDockerignore(repoPath: string): Promise<void> {
  const dockerignorePath = join(repoPath, LOCAL_DOCKERIGNORE_FILE)
  const existing = (await readFile(dockerignorePath, 'utf8').catch(() => ''))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const merged = [...existing]

  for (const entry of DOCKERIGNORE_APPENDIX) {
    if (!existing.includes(entry)) {
      merged.push(entry)
    }
  }

  await writeFile(dockerignorePath, `${merged.join('\n')}\n`, 'utf8')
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
  const nextStandaloneEnabled = await enableNextStandaloneConfig(repoPath, manifest)
  const hasBuildScript = Boolean(manifest?.scripts?.build?.trim())
  const startCommand = nextStandaloneEnabled
    ? 'node .next/standalone/server.js'
    : manifest?.scripts?.start?.trim()
      ? 'npm run start'
      : 'node .'
  const deployInputs = nextStandaloneEnabled
    ? [
        {
          step: 'build',
          include: ['.next/standalone'],
        },
      ]
    : await getOptimizedDeployInputs(repoPath, manifest)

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
      'next-build-cache': {
        directory: '/app/.next/cache',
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
        ...deployInputs,
      ],
      startCommand,
      variables: NODE_DEPLOY_VARIABLES,
    },
    steps: {
      'runtime-local': {
        commands: [],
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
        caches: ['node-modules', 'next-build-cache'],
        commands: hasBuildScript
          ? [
              {
                path: '/app/node_modules/.bin',
              },
              {
                cmd: 'npm run build',
              },
              ...(nextStandaloneEnabled
                ? [
                    {
                      cmd: 'sh -lc \'mkdir -p .next/standalone/.next && if [ -d .next/static ]; then cp -R .next/static .next/standalone/.next/static; fi\'',
                    },
                    {
                      cmd: 'sh -lc \'if [ -d public ]; then mkdir -p .next/standalone/public && cp -R public/. .next/standalone/public; fi\'',
                    },
                  ]
                : [
                    {
                      cmd: 'npm prune --omit=dev',
                    },
                  ]),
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

async function runStreamedCommand(
  command: string,
  args: string[],
  deploymentId: string,
  sse: SSEManager,
  options: {
    cwd?: string
    env?: NodeJS.ProcessEnv
  } = {},
): Promise<StreamedCommandResult> {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const outputLines: string[] = []
  const stdoutPromise = streamProcessOutput(
    deploymentId,
    sse,
    child.stdout,
    outputLines,
    () => undefined,
  )
  const stderrPromise = streamProcessOutput(
    deploymentId,
    sse,
    child.stderr,
    outputLines,
    () => undefined,
  )

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code ?? 1))
  }).catch((error: unknown) => {
    throw new PipelineFailure(
      error instanceof Error
        ? `${command} could not start: ${error.message}`
        : `${command} could not start. Inspect the deployment logs for more detail.`,
      false,
    )
  })

  await Promise.all([stdoutPromise, stderrPromise])

  return {
    exitCode,
    outputLines,
  }
}

async function runRailpackBuild(
  deploymentId: string,
  repoPath: string,
  sse: SSEManager,
  localConfigFile: string | null,
): Promise<StreamedCommandResult> {
  const buildArgs = ['build', '--name', `brimble-${deploymentId}`, '--progress', 'plain']

  if (localConfigFile) {
    buildArgs.push('--config-file', localConfigFile)
  }

  buildArgs.push(repoPath)

  return runStreamedCommand('railpack', buildArgs, deploymentId, sse)
}

async function runOptimizedBuild(
  deploymentId: string,
  gitUrl: string,
  repoPath: string,
  sse: SSEManager,
  imageRef: string,
  cacheRef: string,
  railpackFrontendImage: string,
  localConfigFile: string | null,
): Promise<StreamedCommandResult> {
  const prepareArgs = [
    'prepare',
    '--plan-out',
    LOCAL_RAILPACK_PLAN_FILE,
    '--info-out',
    LOCAL_RAILPACK_INFO_FILE,
  ]

  if (localConfigFile) {
    prepareArgs.push('--config-file', localConfigFile)
  }

  prepareArgs.push('.')

  const prepareResult = await runStreamedCommand('railpack', prepareArgs, deploymentId, sse, {
    cwd: repoPath,
  })

  if (prepareResult.exitCode !== 0) {
    return prepareResult
  }

  const cacheKey = createHash('sha256').update(gitUrl).digest('hex').slice(0, 16)
  await sse.broadcast(
    deploymentId,
    `Using Docker Buildx with repo cache key ${cacheKey} and registry cache ${cacheRef}`,
  )

  const buildResult = await streamDockerCommand(
    [
      'buildx',
      'build',
      '--progress',
      'plain',
      '--build-arg',
      `BUILDKIT_SYNTAX=${railpackFrontendImage || RAILPACK_FRONTEND_FALLBACK}`,
      '--build-arg',
      `cache-key=${cacheKey}`,
      '--cache-from',
      `type=registry,ref=${cacheRef}`,
      '--cache-to',
      `type=registry,ref=${cacheRef},mode=max`,
      '--file',
      LOCAL_RAILPACK_PLAN_FILE,
      '--tag',
      imageRef,
      '--push',
      '--provenance=false',
      '--sbom=false',
      '.',
    ],
    {
      cwd: repoPath,
      env: {
        ...process.env,
        DOCKER_BUILDKIT: '1',
      },
      onLine: async (line) => {
        await sse.broadcast(deploymentId, line)
      },
    },
  )

  return buildResult
}

function shouldFallbackToRailpackCli(outputLines: string[]): boolean {
  const normalizedLines = outputLines.map((line) => line.toLowerCase())
  const mentionsFrontendImage = normalizedLines.some((line) =>
    line.includes('railpack-frontend'),
  )
  const hasRegistryAuthError = normalizedLines.some((line) =>
    line.includes('failed to authorize') ||
    line.includes('failed to fetch anonymous token') ||
    line.includes('pull access denied') ||
    line.includes('error from registry: denied') ||
    line.includes('insufficient_scope'),
  )

  return mentionsFrontendImage && hasRegistryAuthError
}

export async function buildImage(
  deploymentId: string,
  gitUrl: string,
  repoPath: string,
  sse: SSEManager,
  deploymentImageRegistry: string,
  buildCacheRegistry: string,
  railpackFrontendImage: string | null,
  railpackBuilderImage: string | null,
  railpackRuntimeImage: string | null,
): Promise<string> {
  const imageName = `brimble-${deploymentId}`
  const imageRef = `${deploymentImageRegistry}/${deploymentId}:latest`
  const cacheRef = `${buildCacheRegistry}:${createHash('sha1').update(gitUrl).digest('hex')}`

  await sse.broadcast(deploymentId, `Building image ${imageName}`)
  await ensureBuildDockerignore(repoPath)

  const localConfigFile =
    railpackBuilderImage && railpackRuntimeImage
      ? await writeNodeRailpackConfig(repoPath, railpackBuilderImage, railpackRuntimeImage)
      : null

  if (localConfigFile && railpackRuntimeImage) {
    await sse.broadcast(
      deploymentId,
      `Using local Railpack Node base images from ${railpackRuntimeImage}`,
    )
  }

  const buildxVersion = await getBuildxVersion()

  for (let attempt = 0; attempt <= BUILD_RETRY_DELAYS_MS.length; attempt += 1) {
    let result: StreamedCommandResult
    let builtImageReference = imageName

    if (attempt > 0) {
      await sse.broadcast(
        deploymentId,
        `Retrying image build (attempt ${attempt + 1} of ${BUILD_RETRY_DELAYS_MS.length + 1})`,
      )
    }

    if (buildxVersion && railpackFrontendImage && buildxFrontendAvailable !== false) {
      await sse.broadcast(
        deploymentId,
        `Using Docker Buildx (${buildxVersion}) for the optimized image export path`,
      )
      result = await runOptimizedBuild(
        deploymentId,
        gitUrl,
        repoPath,
        sse,
        imageRef,
        cacheRef,
        railpackFrontendImage,
        localConfigFile,
      )
      builtImageReference = imageRef

      if (result.exitCode !== 0 && shouldFallbackToRailpackCli(result.outputLines)) {
        buildxFrontendAvailable = false
        await sse.broadcast(
          deploymentId,
          'Docker Buildx could not pull the Railpack frontend image in this environment. Falling back to the Railpack CLI build path for reliability.',
        )
        result = await runRailpackBuild(deploymentId, repoPath, sse, localConfigFile)
        builtImageReference = imageName
      }
    } else {
      await sse.broadcast(
        deploymentId,
        buildxVersion
          ? railpackFrontendImage
            ? 'Docker Buildx frontend pulls are disabled for this session. Using the Railpack CLI build path instead.'
            : 'Docker Buildx is available, but no Railpack frontend image was configured. Using the Railpack CLI build path instead.'
          : 'Docker Buildx is unavailable in the API container. Falling back to the Railpack CLI build path.',
      )
      result = await runRailpackBuild(deploymentId, repoPath, sse, localConfigFile)
    }

    if (result.exitCode === 0) {
      return builtImageReference
    }

    const failure = classifyBuildFailure(result.exitCode, result.outputLines)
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
    `Build stopped producing output for ${BUILD_OUTPUT_TIMEOUT_MS / 60000} minutes and was canceled.`,
    false,
  )
}
