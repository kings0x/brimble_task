import { useEffect, useRef, useState } from 'react'

import type { LogLine } from '../types'

export function useLogStream(deploymentId: string | null): LogLine[] {
  const [logs, setLogs] = useState<LogLine[]>([])
  const seenEntriesRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setLogs([])
    seenEntriesRef.current = new Set()

    if (!deploymentId) {
      return
    }

    const source = new EventSource(`/api/deployments/${deploymentId}/logs`)

    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as LogLine
        const signature = `${payload.ts}:${payload.line}`

        if (seenEntriesRef.current.has(signature)) {
          return
        }

        seenEntriesRef.current.add(signature)
        setLogs((current) => [...current, payload])
      } catch {
        source.close()
      }
    }

    source.addEventListener('done', () => {
      source.close()
    })

    source.onerror = () => {
      source.close()
    }

    return () => {
      source.close()
    }
  }, [deploymentId])

  return logs
}
