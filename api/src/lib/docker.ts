import { exec } from 'node:child_process'
import { promisify } from 'node:util'

const execAsync = promisify(exec)

async function runDockerCommand(command: string): Promise<string> {
  try {
    const { stdout } = await execAsync(command)
    return stdout.trim()
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Docker command failed with an unknown error.'
    throw new Error(message)
  }
}

export async function runContainer(imageTag: string, port: number): Promise<string> {
  const output = await runDockerCommand(
    `docker run -d -e PORT=3000 -p ${port}:3000 ${imageTag}`,
  )

  if (!output) {
    throw new Error(`Docker did not return a container id for image "${imageTag}".`)
  }

  return output
}

export async function stopContainer(containerId: string): Promise<void> {
  await runDockerCommand(`docker stop ${containerId}`)
}

export async function removeContainer(containerId: string): Promise<void> {
  await runDockerCommand(`docker rm ${containerId}`)
}

export async function getContainerStatus(containerId: string): Promise<string> {
  return runDockerCommand(`docker inspect --format "{{.State.Status}}" ${containerId}`)
}
