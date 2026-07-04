const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'git:', 'ssh:', 'file:'])

const SCP_STYLE_GIT_URL = /^git@[^@/\s]+:.+/

export function isAllowedGitUrl(url: string): boolean {
  const trimmed = url.trim()

  if (!trimmed || trimmed.includes('\0')) {
    return false
  }

  if (SCP_STYLE_GIT_URL.test(trimmed)) {
    return true
  }

  let parsed: URL

  try {
    parsed = new URL(trimmed)
  } catch {
    return false
  }

  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    return false
  }

  if (parsed.protocol === 'file:') {
    return parsed.pathname.length > 1
  }

  return parsed.hostname.length > 0
}

export function getGitUrlValidationError(url: string): string | null {
  if (isAllowedGitUrl(url)) {
    return null
  }

  return 'gitUrl must be a cloneable repository URL (https, http, git, ssh, file, or git@host:path).'
}
