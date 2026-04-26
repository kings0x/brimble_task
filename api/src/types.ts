export type DeploymentStatus =
  | 'pending'
  | 'building'
  | 'deploying'
  | 'running'
  | 'failed'

export interface Project {
  id: string
  name: string
  git_url: string
  created_at: number
  updated_at: number
}

export interface ProjectSummary extends Project {
  deployment_count: number
  latest_deployment_id: string | null
  latest_status: DeploymentStatus | null
  latest_url: string | null
  latest_error: string | null
  latest_deployed_at: number | null
}

export interface Deployment {
  id: string
  project_id: string
  git_url: string
  status: DeploymentStatus
  image_tag: string | null
  port: number | null
  url: string | null
  error: string | null
  created_at: number
}

export interface LogLine {
  id: number
  deployment_id: string
  line: string
  created_at: number
}

export interface CreateProjectInput {
  id: string
  name: string
  git_url: string
  created_at: number
  updated_at: number
}

export interface CreateDeploymentInput {
  id: string
  project_id: string
  git_url: string
  status: DeploymentStatus
  created_at: number
}

export interface AppConfig {
  port: number
  dbPath: string
  caddyAdminUrl: string
  deployBaseUrl: string
  portRangeStart: number
  buildkitHost: string
  deploymentImageRegistry: string
  buildCacheRegistry: string
  railpackFrontendImage: string | null
  railpackBuilderImage: string | null
  railpackRuntimeImage: string | null
}
