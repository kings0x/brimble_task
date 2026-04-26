import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getDeployment } from '../api/client'
import { useLogStream } from '../hooks/useLogStream'
import type { Deployment, LogLine } from '../types'

interface LogPanelOverlayProps {
  deploymentId: string
  onClose(): void
}

type LogTone = 'default' | 'warn' | 'success' | 'error' | 'summary'

interface DecoratedLogLine {
  id: string
  line: string
  tone: LogTone
  ts: number
  href?: string
}

function formatLogTimestamp(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: 'numeric',
    hour12: true,
    minute: '2-digit',
    second: '2-digit',
  })
}

function getLogTone(line: string): LogTone {
  const normalized = line.toLowerCase()

  if (
    normalized.includes('error') ||
    normalized.includes('failed') ||
    normalized.includes('fatal') ||
    normalized.includes('canceled')
  ) {
    return 'error'
  }

  if (
    normalized.includes('warn') ||
    normalized.includes('warning') ||
    normalized.includes('deprecated')
  ) {
    return 'warn'
  }

  if (
    normalized.includes('successfully built image') ||
    normalized.includes('deployment live at') ||
    normalized.includes('image built:') ||
    normalized.includes('container started') ||
    normalized.includes('repository cloned')
  ) {
    return 'success'
  }

  return 'default'
}

function toDecoratedLogs(logs: LogLine[]): DecoratedLogLine[] {
  return logs.map((log, index) => ({
    id: `${log.ts}-${index}`,
    line: log.line,
    tone: getLogTone(log.line),
    ts: log.ts,
  }))
}

function getSummaryLines(deployment: Deployment, summaryTs: number): DecoratedLogLine[] {
  if (deployment.status === 'running' && deployment.url) {
    return [
      {
        id: `summary-top-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
        ts: summaryTs,
      },
      {
        id: `summary-success-${deployment.id}`,
        line: 'BUILD SUCCESSFUL',
        tone: 'success',
        ts: summaryTs,
      },
      {
        id: `summary-link-${deployment.id}`,
        line: deployment.url,
        tone: 'success',
        ts: summaryTs,
        href: deployment.url,
      },
      {
        id: `summary-bottom-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
        ts: summaryTs,
      },
    ]
  }

  if (deployment.status === 'failed') {
    return [
      {
        id: `summary-top-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
        ts: summaryTs,
      },
      {
        id: `summary-failure-${deployment.id}`,
        line: 'DEPLOYMENT FAILED',
        tone: 'error',
        ts: summaryTs,
      },
      ...(deployment.error
        ? [
            {
              id: `summary-error-${deployment.id}`,
              line: deployment.error,
              tone: 'error' as const,
              ts: summaryTs,
            },
          ]
        : []),
      {
        id: `summary-bottom-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
        ts: summaryTs,
      },
    ]
  }

  return []
}

export function LogPanelOverlay({
  deploymentId,
  onClose,
}: LogPanelOverlayProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle')

  const deploymentQuery = useQuery({
    queryKey: ['deployment', deploymentId],
    queryFn: () => getDeployment(deploymentId),
  })
  const deployment: Deployment | null = deploymentQuery.data ?? null
  const logs = useLogStream(deploymentId)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const summaryTs = logs[logs.length - 1]?.ts ?? Date.now()
  const decoratedLogs = useMemo(() => {
    if (!deployment) {
      return toDecoratedLogs(logs)
    }

    return [...toDecoratedLogs(logs), ...getSummaryLines(deployment, summaryTs)]
  }, [deployment, logs, summaryTs])

  const successCount = decoratedLogs.filter((log) => log.tone === 'success').length
  const errorCount = decoratedLogs.filter((log) => log.tone === 'error').length

  useEffect(() => {
    if (!containerRef.current) {
      return
    }

    containerRef.current.scrollTop = containerRef.current.scrollHeight
  }, [decoratedLogs])

  useEffect(() => {
    if (copyState === 'idle') {
      return
    }

    const timeoutId = window.setTimeout(() => setCopyState('idle'), 1500)
    return () => window.clearTimeout(timeoutId)
  }, [copyState])

  function scrollToBottom() {
    if (!containerRef.current) {
      return
    }

    containerRef.current.scrollTop = containerRef.current.scrollHeight
  }

  function handleDownload() {
    const text = decoratedLogs
      .map((log) => `[${formatLogTimestamp(log.ts)}] ${log.line}`)
      .join('\n')
    const anchor = document.createElement('a')
    anchor.href = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`
    anchor.download = `deployment-${deploymentId}.log.txt`
    anchor.click()
  }

  async function handleCopy() {
    const text = decoratedLogs
      .map((log) => `[${formatLogTimestamp(log.ts)}] ${log.line}`)
      .join('\n')

    try {
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
    } catch {
      setCopyState('idle')
    }
  }

  return (
    <div className="log-panel-overlay open" onClick={onClose}>
      <div className="log-panel-backdrop" />
      <div
        className="log-panel"
        style={collapsed ? { height: '44px' } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="log-panel-header">
          <div className="log-panel-title-row">
            <div className="log-panel-title">
              Logs: {deployment?.git_url ?? 'Deployment'}
            </div>
            <div className="log-panel-counts">
              <span className="log-count-ok">[{successCount}]</span>
              <span className="log-count-err">[{errorCount}]</span>
            </div>
          </div>
          <div className="log-panel-actions">
            <button className="log-action-btn" type="button" onClick={scrollToBottom}>
              Bottom
            </button>
            <button className="log-action-btn" type="button" onClick={handleDownload}>
              Download
            </button>
            <button className="log-action-btn" type="button" onClick={handleCopy}>
              {copyState === 'copied' ? 'Copied' : 'Copy'}
            </button>
            <button
              className="log-action-btn"
              type="button"
              onClick={() => setCollapsed((current) => !current)}
            >
              {collapsed ? 'Expand' : 'Collapse'}
            </button>
            <button className="log-action-close" type="button" onClick={onClose}>
              x
            </button>
          </div>
        </div>

        {!collapsed ? (
          <div className="log-content" ref={containerRef}>
            {decoratedLogs.length === 0 ? (
              <div className="log-entry">
                <div className="log-entry-status">
                  <div className="log-spinner-sm" />
                </div>
                <div className="log-entry-content">
                  <div className="log-entry-label queued">Waiting for log output...</div>
                </div>
              </div>
            ) : (
              decoratedLogs.map((log) => (
                <div key={log.id} className="log-entry">
                  <div className="log-entry-status">
                    {log.tone === 'success' ? <div className="log-dot-green" /> : null}
                    {log.tone === 'warn' ? <div className="log-dot-amber" /> : null}
                    {log.tone === 'error' ? (
                      <span style={{ color: '#f87171', fontSize: 10 }}>x</span>
                    ) : null}
                  </div>
                  <div className="log-entry-content">
                    {log.tone === 'warn' ? (
                      <div className="log-entry-warn">{log.line}</div>
                    ) : null}
                    {log.tone === 'error' ? (
                      <div style={{ color: '#f87171', overflowWrap: 'anywhere' }}>
                        {log.line}
                      </div>
                    ) : null}
                    {log.tone === 'success' ? (
                      log.href ? (
                        <div>
                          <a
                            href={log.href}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#4ade80', overflowWrap: 'anywhere' }}
                          >
                            {log.line}
                          </a>
                        </div>
                      ) : (
                        <div style={{ color: '#4ade80', overflowWrap: 'anywhere' }}>
                          {log.line}
                        </div>
                      )
                    ) : null}
                    {log.tone === 'summary' ? (
                      <div className="log-entry-label" style={{ color: '#555' }}>
                        {log.line}
                      </div>
                    ) : null}
                    {log.tone === 'default' ? (
                      <div className="log-entry-label">
                        {log.href ? (
                          <a href={log.href} target="_blank" rel="noreferrer">
                            {log.line}
                          </a>
                        ) : (
                          log.line
                        )}
                      </div>
                    ) : null}
                  </div>
                  <div className="log-entry-time">{formatLogTimestamp(log.ts)}</div>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
