export interface PortAllocator {
  allocatePort(): number
  releasePort(port: number): void
}

export function createPortAllocator(portRangeStart: number): PortAllocator {
  const usedPorts = new Set<number>()
  let nextPort = portRangeStart

  return {
    allocatePort() {
      while (usedPorts.has(nextPort)) {
        nextPort += 1
      }

      if (nextPort > 65535) {
        throw new Error('No ports available in the configured allocation range.')
      }

      const allocatedPort = nextPort
      usedPorts.add(allocatedPort)
      nextPort += 1

      return allocatedPort
    },
    releasePort(port) {
      usedPorts.delete(port)
      if (port < nextPort) {
        nextPort = port
      }
    },
  }
}
