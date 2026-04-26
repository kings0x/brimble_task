import type {
  CreateProjectResult,
  Deployment,
  Project,
  ProjectSummary,
} from '../types'

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${input}`, init)

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || `Request failed with status ${response.status}.`)
  }

  return (await response.json()) as T
}

export function getProjects(): Promise<ProjectSummary[]> {
  return request<ProjectSummary[]>('/projects')
}

export function getProject(id: string): Promise<Project> {
  return request<Project>(`/projects/${id}`)
}

export function getProjectDeployments(projectId: string): Promise<Deployment[]> {
  return request<Deployment[]>(`/projects/${projectId}/deployments`)
}

export function getDeployment(id: string): Promise<Deployment> {
  return request<Deployment>(`/deployments/${id}`)
}

export function createProject(name: string, gitUrl: string): Promise<CreateProjectResult> {
  return request<CreateProjectResult>('/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gitUrl, name }),
  })
}

export function redeployProject(projectId: string): Promise<Deployment> {
  return request<Deployment>(`/projects/${projectId}/redeploy`, {
    method: 'POST',
  })
}
