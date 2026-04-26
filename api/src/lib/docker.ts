import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface StreamDockerCommandOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
  onLine?: (line: string) => Promise<void> | void
}

async function runDockerCommand(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('docker', args)
    return stdout.trim()
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Docker command failed with an unknown error.'
    throw new Error(message)
  }
}

async function collectStreamLines(
  stream: NodeJS.ReadableStream | null,
  outputLines: string[],
  onLine?: (line: string) => Promise<void> | void,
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

    if (onLine) {
      linePromises.push(Promise.resolve(onLine(line)))
    }
  })

  await new Promise<void>((resolve) => {
    reader.on('close', () => resolve())
  })

  await Promise.allSettled(linePromises)
}

export async function streamDockerCommand(
  args: string[],
  options: StreamDockerCommandOptions = {},
): Promise<{ exitCode: number; outputLines: string[] }> {
  const child = spawn('docker', args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const outputLines: string[] = []
  const stdoutPromise = collectStreamLines(child.stdout, outputLines, options.onLine)
  const stderrPromise = collectStreamLines(child.stderr, outputLines, options.onLine)

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code ?? 1))
  })

  await Promise.all([stdoutPromise, stderrPromise])

  return {
    exitCode,
    outputLines,
  }
}

export async function getBuildxVersion(): Promise<string | null> {
  try {
    const version = await runDockerCommand(['buildx', 'version'])
    return version || null
  } catch {
    return null
  }
}

export async function runContainer(imageTag: string, port: number): Promise<string> {
  const output = await runDockerCommand([
    'run',
    '-d',
    '-e',
    'PORT=3000',
    '-p',
    `${port}:3000`,
    imageTag,
  ])

  if (!output) {
    throw new Error(`Docker did not return a container id for image "${imageTag}".`)
  }

  return output
}

export async function stopContainer(containerId: string): Promise<void> {
  await runDockerCommand(['stop', containerId])
}

export async function removeContainer(containerId: string): Promise<void> {
  await runDockerCommand(['rm', containerId])
}

export async function getContainerStatus(containerId: string): Promise<string> {
  return runDockerCommand(['inspect', '--format', '{{.State.Status}}', containerId])
}
