import { Hono } from 'hono'
import { v4 as uuidv4 } from 'uuid'

import type { Queries } from '../db/queries.js'
import { getGitUrlValidationError } from '../lib/git-url.js'

interface PipelineRunner {
  runPipeline(deploymentId: string, gitUrl: string): Promise<void>
}

interface ProjectsRouteDependencies {
  pipeline: PipelineRunner
  queries: Queries
}

interface CreateProjectBody {
  gitUrl: string
  name: string
}

function isCreateProjectBody(value: unknown): value is CreateProjectBody {
  if (!value || typeof value !== 'object') {
    return false
  }

  return (
    'gitUrl' in value &&
    typeof value.gitUrl === 'string' &&
    value.gitUrl.trim().length > 0 &&
    'name' in value &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0
  )
}

export function createProjectsRouter({
  pipeline,
  queries,
}: ProjectsRouteDependencies): Hono {
  const router = new Hono()

  router.post('/', async (c) => {
    const body = await c.req.json().catch(() => null)

    if (!isCreateProjectBody(body)) {
      return c.json(
        { error: 'Request body must include non-empty name and gitUrl strings.' },
        400,
      )
    }

    const gitUrl = body.gitUrl.trim()
    const gitUrlError = getGitUrlValidationError(gitUrl)

    if (gitUrlError) {
      return c.json({ error: gitUrlError }, 400)
    }

    const now = Date.now()
    const project = queries.createProject({
      id: uuidv4(),
      name: body.name.trim(),
      git_url: gitUrl,
      created_at: now,
      updated_at: now,
    })
    const deployment = queries.createDeployment({
      id: uuidv4(),
      project_id: project.id,
      git_url: project.git_url,
      status: 'pending',
      created_at: now,
    })

    void pipeline.runPipeline(deployment.id, deployment.git_url)

    return c.json({ project, deployment }, 201)
  })

  router.get('/', (c) => c.json(queries.getAllProjects()))

  router.get('/:id', (c) => {
    const project = queries.getProject(c.req.param('id'))

    if (!project) {
      return c.json({ error: 'Project not found.' }, 404)
    }

    return c.json(project)
  })

  router.get('/:id/deployments', (c) => {
    const project = queries.getProject(c.req.param('id'))

    if (!project) {
      return c.json({ error: 'Project not found.' }, 404)
    }

    return c.json(queries.getDeploymentsForProject(project.id))
  })

  router.post('/:id/redeploy', (c) => {
    const project = queries.getProject(c.req.param('id'))

    if (!project) {
      return c.json({ error: 'Project not found.' }, 404)
    }

    const deployment = queries.createDeployment({
      id: uuidv4(),
      project_id: project.id,
      git_url: project.git_url,
      status: 'pending',
      created_at: Date.now(),
    })

    void pipeline.runPipeline(deployment.id, deployment.git_url)

    return c.json(deployment, 201)
  })

  return router
}
