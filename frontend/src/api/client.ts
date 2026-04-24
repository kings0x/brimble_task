import type { Deployment } from '../types'

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${input}`, init)

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || `Request failed with status ${response.status}.`)
  }

  return (await response.json()) as T
}

export function getDeployments(): Promise<Deployment[]> {
  return request<Deployment[]>('/deployments')
}

export function getDeployment(id: string): Promise<Deployment> {
  return request<Deployment>(`/deployments/${id}`)
}

export function createDeployment(gitUrl: string): Promise<Deployment> {
  return request<Deployment>('/deployments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gitUrl }),
  })
}
