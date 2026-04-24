import { useEffect, useRef } from 'react'

import { useLogStream } from '../hooks/useLogStream'

interface LogStreamProps {
  deploymentId: string
}

export function LogStream({ deploymentId }: LogStreamProps) {
  const logs = useLogStream(deploymentId)
  const logContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const node = logContainerRef.current

    if (!node) {
      return
    }

    node.scrollTop = node.scrollHeight
  }, [logs])

  return (
    <div className="log-shell">
      <div ref={logContainerRef} className="log-panel">
        {logs.length === 0 ? (
          <div className="log-empty">Waiting for log output...</div>
        ) : (
          logs.map((log, index) => (
            <div key={`${log.ts}-${index}`} className="log-line">
              {log.line}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
