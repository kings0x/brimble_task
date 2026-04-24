import type Database from 'better-sqlite3'

import type { CreateDeploymentInput, Deployment, DeploymentStatus, LogLine } from '../types.js'

export interface Queries {
  createDeployment(deployment: CreateDeploymentInput): Deployment
  getDeployment(id: string): Deployment | undefined
  getAllDeployments(): Deployment[]
  updateStatus(id: string, status: DeploymentStatus): void
  updateDeploymentBuild(id: string, imageTag: string): void
  updateDeploymentRun(id: string, port: number): void
  updateDeploymentUrl(id: string, url: string): void
  setDeploymentError(id: string, error: string): void
  insertLog(deploymentId: string, line: string): LogLine
  getLogsForDeployment(deploymentId: string): LogLine[]
}

export function createQueries(db: Database.Database): Queries {
  const createDeploymentStatement = db.prepare(`
    INSERT INTO deployments (
      id,
      git_url,
      status,
      created_at
    ) VALUES (
      @id,
      @git_url,
      @status,
      @created_at
    )
  `)

  const getDeploymentStatement = db.prepare(`
    SELECT
      id,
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
      git_url,
      status,
      image_tag,
      port,
      url,
      error,
      created_at
    FROM deployments
    ORDER BY created_at DESC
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

  return {
    createDeployment(deployment) {
      createDeploymentStatement.run(deployment)
      return getDeploymentStatement.get(deployment.id) as Deployment
    },
    getDeployment(id) {
      return getDeploymentStatement.get(id) as Deployment | undefined
    },
    getAllDeployments() {
      return getAllDeploymentsStatement.all() as Deployment[]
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
