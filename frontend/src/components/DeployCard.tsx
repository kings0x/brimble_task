import { useEffect, useState } from 'react'

import type { Deployment } from '../types'
import { LogStream } from './LogStream'

interface DeployCardProps {
  deployment: Deployment
  isSelected: boolean
  onSelect(deploymentId: string): void
}

const statusLabels: Record<Deployment['status'], string> = {
  pending: 'Pending',
  building: 'Building',
  deploying: 'Deploying',
  running: 'Running',
  failed: 'Failed',
}

export function DeployCard({ deployment, isSelected, onSelect }: DeployCardProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (copyState === 'idle') {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setCopyState('idle')
    }, 1800)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [copyState])

  async function handleCopy(url: string, event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()

    try {
      await navigator.clipboard.writeText(url)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <article className={`deployment-card${isSelected ? ' selected' : ''}`}>
      <button
        className="deployment-button"
        type="button"
        onClick={() => onSelect(isSelected ? '' : deployment.id)}
      >
        <div className="deployment-topline">
          <p className="deployment-url">{deployment.git_url}</p>
          <span className={`status-pill ${deployment.status}`}>
            {statusLabels[deployment.status]}
          </span>
        </div>

        <div className="deployment-meta">
          <span className="meta-chip">
            Created {new Date(deployment.created_at).toLocaleString()}
          </span>
          {deployment.image_tag ? (
            <span className="meta-chip">Image {deployment.image_tag}</span>
          ) : null}
          {deployment.port ? <span className="meta-chip">Port {deployment.port}</span> : null}
        </div>

        <div className="deployment-footer">
          <div className="deployment-links">
            {deployment.url ? (
              <>
                <a
                  className="ghost-button"
                  href={deployment.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                >
                  Open app
                </a>
                <button
                  className="ghost-button"
                  type="button"
                  onClick={(event) => handleCopy(deployment.url!, event)}
                >
                  {copyState === 'copied'
                    ? 'Copied'
                    : copyState === 'failed'
                      ? 'Copy failed'
                      : 'Copy link'}
                </button>
                <a
                  className="deployment-live-link"
                  href={deployment.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  title={deployment.url}
                >
                  {deployment.url}
                </a>
              </>
            ) : null}
            <span className="helper-note">
              {deployment.status === 'failed'
                ? isSelected
                  ? 'Hide failure logs'
                  : 'Inspect failure logs'
                : isSelected
                  ? 'Hide logs'
                  : 'Inspect logs'}
            </span>
          </div>

          {deployment.error ? <span className="error-text">{deployment.error}</span> : null}
        </div>
      </button>

      {isSelected ? <LogStream deployment={deployment} /> : null}
    </article>
  )
}
