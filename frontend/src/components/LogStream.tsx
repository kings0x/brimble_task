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
  href?: string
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
  }))
}

function getSummaryLines(deployment: Deployment): DecoratedLogLine[] {
  if (deployment.status === 'running' && deployment.url) {
    return [
      {
        id: `summary-top-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
      },
      {
        id: `summary-success-${deployment.id}`,
        line: 'BUILD SUCCESSFUL',
        tone: 'success',
      },
      {
        id: `summary-link-${deployment.id}`,
        line: deployment.url,
        tone: 'success',
        href: deployment.url,
      },
      {
        id: `summary-bottom-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
      },
    ]
  }

  if (deployment.status === 'failed') {
    return [
      {
        id: `summary-top-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
      },
      {
        id: `summary-failure-${deployment.id}`,
        line: 'DEPLOYMENT FAILED',
        tone: 'error',
      },
      ...(deployment.error
        ? [
            {
              id: `summary-error-${deployment.id}`,
              line: deployment.error,
              tone: 'error' as const,
            },
          ]
        : []),
      {
        id: `summary-bottom-${deployment.id}`,
        line: '===========================',
        tone: 'summary',
      },
    ]
  }

  return []
}

export function LogStream({ deployment }: LogStreamProps) {
  const logs = useLogStream(deployment.id)
  const logContainerRef = useRef<HTMLDivElement | null>(null)
  const decoratedLogs = [...toDecoratedLogs(logs), ...getSummaryLines(deployment)]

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
              {log.href ? (
                <a href={log.href} target="_blank" rel="noreferrer">
                  {log.line}
                </a>
              ) : (
                log.line
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
