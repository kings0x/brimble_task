import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'

import type { Deployment } from '../types'

interface DeployCardProps {
  deployment: Deployment
  isSelected: boolean
  onLogOpen(deploymentId: string): void
  onSelect(deploymentId: string): void
}

const statusLabels: Record<Deployment['status'], string> = {
  pending: 'Pending',
  building: 'Building',
  deploying: 'Deploying',
  running: 'Successful',
  failed: 'Failed',
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts

  if (diff < 60_000) {
    return 'just now'
  }

  if (diff < 3_600_000) {
    return `${Math.floor(diff / 60_000)}m ago`
  }

  if (diff < 86_400_000) {
    return `${Math.floor(diff / 3_600_000)}h ago`
  }

  return `${Math.floor(diff / 86_400_000)}d ago`
}

function truncateGitUrl(gitUrl: string): string {
  return gitUrl.length > 36 ? `${gitUrl.slice(0, 33)}...` : gitUrl
}

export function DeployCard({
  deployment,
  isSelected,
  onLogOpen,
  onSelect,
}: DeployCardProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [menuOpen, setMenuOpen] = useState(false)
  const rowRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (copyState === 'idle') {
      return
    }

    const timeoutId = window.setTimeout(() => setCopyState('idle'), 1800)
    return () => window.clearTimeout(timeoutId)
  }, [copyState])

  useEffect(() => {
    if (!isSelected && menuOpen) {
      setMenuOpen(false)
    }
  }, [isSelected, menuOpen])

  useEffect(() => {
    if (!menuOpen) {
      return
    }

    function handleDocumentClick(event: globalThis.MouseEvent) {
      if (rowRef.current?.contains(event.target as Node)) {
        return
      }

      setMenuOpen(false)
    }

    document.addEventListener('click', handleDocumentClick)
    return () => document.removeEventListener('click', handleDocumentClick)
  }, [menuOpen])

  const truncatedGitUrl = useMemo(() => truncateGitUrl(deployment.git_url), [deployment.git_url])
  const statusLabel = statusLabels[deployment.status]

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  function handleCopyUrl(event: MouseEvent<HTMLSpanElement>) {
    event.stopPropagation()
    void copyValue(deployment.url ?? deployment.git_url)
  }

  function handleCopyLink(event: MouseEvent<HTMLDivElement>) {
    event.stopPropagation()
    void copyValue(deployment.url ?? deployment.git_url)
    setMenuOpen(false)
  }

  function toggleMenu(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    onSelect(deployment.id)
    setMenuOpen((current) => !current)
  }

  return (
    <div
      ref={rowRef}
      className="deploy-row"
      onClick={() => {
        onSelect(deployment.id)
        onLogOpen(deployment.id)
      }}
    >
      <div className="deploy-col-name">
        <div className="deploy-name" title={deployment.git_url}>
          {truncatedGitUrl}
          <span
            className="copy-icon-sm"
            onClick={handleCopyUrl}
            title={
              copyState === 'copied'
                ? 'Copied'
                : copyState === 'failed'
                  ? 'Copy failed'
                  : 'Copy URL'
            }
          >
            📋
          </span>
        </div>
        <div className="deploy-env">PRODUCTION</div>
      </div>

      <div className="deploy-col-status">
        <div className="status-line">
          {deployment.status === 'running' ? (
            <span className="dot-green" />
          ) : deployment.status === 'failed' ? (
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#f87171',
                display: 'inline-block',
              }}
            />
          ) : (
            <div className="log-spinner-sm" />
          )}
          {statusLabel}
        </div>
        <div className="deploy-duration">{deployment.image_tag ?? '—'}</div>
      </div>

      <div className="deploy-col-commit">
        <div className="commit-msg">{deployment.error ?? 'Deployment pipeline'}</div>
        <div className="commit-branch">🔀 {deployment.git_url}</div>
      </div>

      <div className="deploy-col-meta">
        <div className="meta-time">{relativeTime(deployment.created_at)}</div>
        <div className="meta-author">{deployment.port ? `port ${deployment.port}` : ''}</div>
      </div>

      <button className="deploy-menu-btn" type="button" onClick={toggleMenu}>
        ⋮
      </button>
      {menuOpen ? (
        <div className="deploy-dropdown open">
          {deployment.url ? (
            <div
              className="deploy-dd-item"
              onClick={(event) => {
                event.stopPropagation()
                window.open(deployment.url!, '_blank', 'noopener,noreferrer')
                setMenuOpen(false)
              }}
            >
              ↗ Visit site
            </div>
          ) : null}
          <div className="deploy-dd-item" onClick={handleCopyLink}>
            📋 {copyState === 'copied' ? 'Copied' : 'Copy URL'}
          </div>
          {deployment.url ? (
            <div
              className="deploy-dd-item"
              onClick={(event) => {
                event.stopPropagation()
                onSelect(deployment.id)
                onLogOpen(deployment.id)
                setMenuOpen(false)
              }}
            >
              📋 View logs
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
