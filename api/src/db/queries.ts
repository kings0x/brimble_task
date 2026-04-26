import type Database from 'better-sqlite3'

import type {
  CreateDeploymentInput,
  CreateProjectInput,
  Deployment,
  DeploymentStatus,
  LogLine,
  Project,
  ProjectSummary,
} from '../types.js'

export interface Queries {
  createProject(project: CreateProjectInput): Project
  getProject(id: string): Project | undefined
  getAllProjects(): ProjectSummary[]
  deleteProject(id: string): void
  createDeployment(deployment: CreateDeploymentInput): Deployment
  getDeployment(id: string): Deployment | undefined
  getAllDeployments(): Deployment[]
  getDeploymentsForProject(projectId: string): Deployment[]
  updateStatus(id: string, status: DeploymentStatus): void
  updateDeploymentBuild(id: string, imageTag: string): void
  updateDeploymentRun(id: string, port: number): void
  updateDeploymentUrl(id: string, url: string): void
  setDeploymentError(id: string, error: string): void
  insertLog(deploymentId: string, line: string): LogLine
  getLogsForDeployment(deploymentId: string): LogLine[]
}

export function createQueries(db: Database.Database): Queries {
  const createProjectStatement = db.prepare(`
    INSERT INTO projects (
      id,
      name,
      git_url,
      created_at,
      updated_at
    ) VALUES (
      @id,
      @name,
      @git_url,
      @created_at,
      @updated_at
    )
  `)

  const getProjectStatement = db.prepare(`
    SELECT
      id,
      name,
      git_url,
      created_at,
      updated_at
    FROM projects
    WHERE id = ?
  `)

  const getAllProjectsStatement = db.prepare(`
    SELECT
      p.id,
      p.name,
      p.git_url,
      p.created_at,
      p.updated_at,
      (
        SELECT COUNT(*)
        FROM deployments d
        WHERE d.project_id = p.id
      ) AS deployment_count,
      (
        SELECT d.id
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT 1
      ) AS latest_deployment_id,
      (
        SELECT d.status
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT 1
      ) AS latest_status,
      (
        SELECT d.url
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT 1
      ) AS latest_url,
      (
        SELECT d.error
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT 1
      ) AS latest_error,
      (
        SELECT d.created_at
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT 1
      ) AS latest_deployed_at
    FROM projects p
    ORDER BY p.updated_at DESC, p.created_at DESC
  `)

  const deleteProjectStatement = db.prepare(`
    DELETE FROM projects
    WHERE id = ?
  `)

  const createDeploymentStatement = db.prepare(`
    INSERT INTO deployments (
      id,
      project_id,
      git_url,
      status,
      created_at
    ) VALUES (
      @id,
      @project_id,
      @git_url,
      @status,
      @created_at
    )
  `)

  const getDeploymentStatement = db.prepare(`
    SELECT
      id,
      project_id,
      git_url,
      status,
      image_tag,
      port,
      url,
      error,
      created_at
    FROM deployments
    WHERE id = ?
  `)

  const getAllDeploymentsStatement = db.prepare(`
    SELECT
      id,
      project_id,
      git_url,
      status,
      image_tag,
      port,
      url,
      error,
      created_at
    FROM deployments
    ORDER BY created_at DESC, id DESC
  `)

  const getDeploymentsForProjectStatement = db.prepare(`
    SELECT
      id,
      project_id,
      git_url,
      status,
      image_tag,
      port,
      url,
      error,
      created_at
    FROM deployments
    WHERE project_id = ?
    ORDER BY created_at DESC, id DESC
  `)

  const updateProjectTimestampStatement = db.prepare(`
    UPDATE projects
    SET updated_at = @updated_at
    WHERE id = @id
  `)

  const updateStatusStatement = db.prepare(`
    UPDATE deployments
    SET status = @status
    WHERE id = @id
  `)

  const updateDeploymentBuildStatement = db.prepare(`
    UPDATE deployments
    SET image_tag = @image_tag
    WHERE id = @id
  `)

  const updateDeploymentRunStatement = db.prepare(`
    UPDATE deployments
    SET port = @port
    WHERE id = @id
  `)

  const updateDeploymentUrlStatement = db.prepare(`
    UPDATE deployments
    SET url = @url
    WHERE id = @id
  `)

  const setDeploymentErrorStatement = db.prepare(`
    UPDATE deployments
    SET error = @error
    WHERE id = @id
  `)

  const insertLogStatement = db.prepare(`
    INSERT INTO logs (
      deployment_id,
      line,
      created_at
    ) VALUES (
      @deployment_id,
      @line,
      @created_at
    )
  `)

  const getLogByIdStatement = db.prepare(`
    SELECT
      id,
      deployment_id,
      line,
      created_at
    FROM logs
    WHERE id = ?
  `)

  const getLogsForDeploymentStatement = db.prepare(`
    SELECT
      id,
      deployment_id,
      line,
      created_at
    FROM logs
    WHERE deployment_id = ?
    ORDER BY created_at ASC, id ASC
  `)

  const createDeploymentWithProjectTouch = db.transaction(
    (deployment: CreateDeploymentInput): Deployment => {
      createDeploymentStatement.run(deployment)
      updateProjectTimestampStatement.run({
        id: deployment.project_id,
        updated_at: deployment.created_at,
      })
      return getDeploymentStatement.get(deployment.id) as Deployment
    },
  )

  return {
    createProject(project) {
      createProjectStatement.run(project)
      return getProjectStatement.get(project.id) as Project
    },
    getProject(id) {
      return getProjectStatement.get(id) as Project | undefined
    },
    getAllProjects() {
      return getAllProjectsStatement.all() as ProjectSummary[]
    },
    deleteProject(id) {
      deleteProjectStatement.run(id)
    },
    createDeployment(deployment) {
      return createDeploymentWithProjectTouch(deployment)
    },
    getDeployment(id) {
      return getDeploymentStatement.get(id) as Deployment | undefined
    },
    getAllDeployments() {
      return getAllDeploymentsStatement.all() as Deployment[]
    },
    getDeploymentsForProject(projectId) {
      return getDeploymentsForProjectStatement.all(projectId) as Deployment[]
    },
    updateStatus(id, status) {
      updateStatusStatement.run({ id, status })
    },
    updateDeploymentBuild(id, imageTag) {
      updateDeploymentBuildStatement.run({ id, image_tag: imageTag })
    },
    updateDeploymentRun(id, port) {
      updateDeploymentRunStatement.run({ id, port })
    },
    updateDeploymentUrl(id, url) {
      updateDeploymentUrlStatement.run({ id, url })
    },
    setDeploymentError(id, error) {
      setDeploymentErrorStatement.run({ id, error })
    },
    insertLog(deploymentId, line) {
      const created_at = Date.now()
      const result = insertLogStatement.run({
        deployment_id: deploymentId,
        line,
        created_at,
      })

      return getLogByIdStatement.get(result.lastInsertRowid) as LogLine
    },
    getLogsForDeployment(deploymentId) {
      return getLogsForDeploymentStatement.all(deploymentId) as LogLine[]
    },
  }
}
