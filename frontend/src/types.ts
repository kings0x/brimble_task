export type DeploymentStatus =
  | 'pending'
  | 'building'
  | 'deploying'
  | 'running'
  | 'failed'

export interface Deployment {
  id: string
  git_url: string
  status: DeploymentStatus
  image_tag: string | null
  port: number | null
  url: string | null
  error: string | null
  created_at: number
}

export interface LogLine {
  line: string
  ts: number
}
