import { Hono } from 'hono'
import { v4 as uuidv4 } from 'uuid'

import type { Queries } from '../db/queries.js'

interface PipelineRunner {
  runPipeline(deploymentId: string, gitUrl: string): Promise<void>
}

interface DeploymentsRouteDependencies {
  pipeline: PipelineRunner
  queries: Queries
}

function isCreateDeploymentBody(value: unknown): value is { gitUrl: string } {
  if (!value || typeof value !== 'object') {
    return false
  }

  return (
    'gitUrl' in value &&
    typeof value.gitUrl === 'string' &&
    value.gitUrl.trim().length > 0
  )
}

export function createDeploymentsRouter({
  pipeline,
  queries,
}: DeploymentsRouteDependencies): Hono {
  const router = new Hono()

  router.post('/', async (c) => {
    const body = await c.req.json().catch(() => null)

    if (!isCreateDeploymentBody(body)) {
      return c.json({ error: 'Request body must include a non-empty gitUrl string.' }, 400)
    }

    const deployment = queries.createDeployment({
      id: uuidv4(),
      git_url: body.gitUrl.trim(),
      status: 'pending',
      created_at: Date.now(),
    })

    void pipeline.runPipeline(deployment.id, deployment.git_url)

    return c.json(deployment, 201)
  })

  router.get('/', (c) => c.json(queries.getAllDeployments()))

  router.get('/:id', (c) => {
    const deployment = queries.getDeployment(c.req.param('id'))

    if (!deployment) {
      return c.json({ error: 'Deployment not found.' }, 404)
    }

    return c.json(deployment)
  })

  return router
}
