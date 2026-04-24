const NETWORK_FAILURE_PATTERNS = [
  'could not resolve host',
  'temporary failure in name resolution',
  'connection timed out',
  'connection reset by peer',
  'remote end hung up unexpectedly',
  'unexpected disconnect while reading sideband packet',
  'early eof',
  'rpc failed',
  'tls handshake timeout',
  'context deadline exceeded',
  'i/o timeout',
  'error decoding response body',
  'error reading a body from connection',
  'econnreset',
  'etimedout',
  'eai_again',
  'enotfound',
  'connection refused',
]

const CLONE_ACCESS_PATTERNS = [
  'repository not found',
  'authentication failed',
  'permission denied (publickey)',
  'could not read from remote repository',
  'could not read username for',
  'terminal prompts disabled',
  'authentication required',
  'access denied',
  'not found',
]

const BUILD_UNSUPPORTED_PATTERNS = [
  'could not determine how to build the app',
  'error if no start command is found',
  'script start.sh not found',
  'no start command',
]

const BUILD_LOCKFILE_PATTERNS = [
  'npm ci can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync',
  'please update your lock file with `npm install` before continuing',
  'please update your lock file with "npm install" before continuing',
]

const LOW_SIGNAL_DETAIL_PATTERNS = [
  'unrecognized image format',
  'build still running with no new output',
]

function normalizeLine(line: string): string {
  return line.trim().replace(/\s+/g, ' ')
}

function includesPattern(lines: string[], patterns: string[]): boolean {
  return lines.some((line) => {
    const normalized = line.toLowerCase()
    return patterns.some((pattern) => normalized.includes(pattern))
  })
}

function getLastRelevantLine(lines: string[]): string | null {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]

    if (line === undefined) {
      continue
    }

    const normalized = normalizeLine(line)

    if (!normalized) {
      continue
    }

    const lowerNormalized = normalized.toLowerCase()

    if (
      LOW_SIGNAL_DETAIL_PATTERNS.some((pattern) => lowerNormalized.includes(pattern))
    ) {
      continue
    }

    return normalized
  }

  return null
}

function appendLastDetail(summary: string, lines: string[]): string {
  const lastRelevantLine = getLastRelevantLine(lines)

  if (!lastRelevantLine) {
    return summary
  }

  return `${summary} Last detail: ${lastRelevantLine}`
}

export class PipelineFailure extends Error {
  readonly retryable: boolean

  constructor(message: string, retryable: boolean) {
    super(message)
    this.name = 'PipelineFailure'
    this.retryable = retryable
  }
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export function formatPipelineError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  return 'Deployment failed for an unknown reason. Inspect the deployment logs for more detail.'
}

export function classifyCloneFailure(exitCode: number, outputLines: string[]): PipelineFailure {
  if (includesPattern(outputLines, NETWORK_FAILURE_PATTERNS)) {
    return new PipelineFailure(
      appendLastDetail(
        'Repository clone failed after repeated network problems. Check connectivity to the git host and try again.',
        outputLines,
      ),
      true,
    )
  }

  if (includesPattern(outputLines, CLONE_ACCESS_PATTERNS)) {
    return new PipelineFailure(
      appendLastDetail(
        'Repository clone failed. Make sure the repository URL is correct and accessible from this environment.',
        outputLines,
      ),
      false,
    )
  }

  return new PipelineFailure(
    appendLastDetail(
      `Repository clone failed with exit code ${exitCode}. Inspect the deployment logs for the git error output.`,
      outputLines,
    ),
    false,
  )
}

export function classifyBuildFailure(exitCode: number, outputLines: string[]): PipelineFailure {
  if (includesPattern(outputLines, NETWORK_FAILURE_PATTERNS)) {
    return new PipelineFailure(
      appendLastDetail(
        'Build failed after repeated network problems while pulling images or downloading dependencies. Try again when network access is stable.',
        outputLines,
      ),
      true,
    )
  }

  if (includesPattern(outputLines, BUILD_UNSUPPORTED_PATTERNS)) {
    return new PipelineFailure(
      appendLastDetail(
        'Railpack could not determine how to build this repository. Check that the repo has a supported runtime and a runnable start command.',
        outputLines,
      ),
      false,
    )
  }

  if (includesPattern(outputLines, BUILD_LOCKFILE_PATTERNS)) {
    return new PipelineFailure(
      appendLastDetail(
        'Build failed because package.json and package-lock.json are out of sync. Run npm install in the repository, commit the updated lockfile, and deploy again.',
        outputLines,
      ),
      false,
    )
  }

  return new PipelineFailure(
    appendLastDetail(
      `Railpack build failed with exit code ${exitCode}. Inspect the deployment logs for the failing build step.`,
      outputLines,
    ),
    false,
  )
}
