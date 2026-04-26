import { useEffect, useRef } from 'react'

import type { Deployment, LogLine } from '../types'
import { useLogStream } from '../hooks/useLogStream'

interface LogStreamProps {
  deployment: Deployment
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
    normalized.includes('deprecated') ||
    line.includes('⚠')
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

export function LogStream({ deployment }: LogStreamProps) {
  const logs = useLogStream(deployment.id)
  const logContainerRef = useRef<HTMLDivElement | null>(null)
  const summaryTs = logs[logs.length - 1]?.ts ?? Date.now()
  const decoratedLogs = [...toDecoratedLogs(logs), ...getSummaryLines(deployment, summaryTs)]

  useEffect(() => {
    const node = logContainerRef.current

    if (!node) {
      return
    }

    node.scrollTop = node.scrollHeight
  }, [decoratedLogs])

  return (
    <div className="log-shell">
      <div ref={logContainerRef} className="log-panel">
        {decoratedLogs.length === 0 ? (
          <div className="log-empty">Waiting for log output...</div>
        ) : (
          decoratedLogs.map((log) => (
            <div key={log.id} className={`log-line ${log.tone}`}>
              <span className="log-line-body">
                {log.href ? (
                  <a href={log.href} target="_blank" rel="noreferrer">
                    {log.line}
                  </a>
                ) : (
                  log.line
                )}
              </span>
              <span className="log-line-ts">{formatLogTimestamp(log.ts)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
