import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { createDeployment } from '../api/client'

interface DeployFormProps {
  onCreated(deploymentId: string): void
}

export function DeployForm({ onCreated }: DeployFormProps) {
  const queryClient = useQueryClient()
  const [gitUrl, setGitUrl] = useState('')

  const deploymentMutation = useMutation({
    mutationFn: createDeployment,
    onSuccess: async (deployment) => {
      setGitUrl('')
      onCreated(deployment.id)
      await queryClient.invalidateQueries({ queryKey: ['deployments'] })
    },
  })

  return (
    <div className="panel">
      <div className="panel-inner">
        <h2 className="panel-title">Launch a repo</h2>
        <p className="panel-copy">
          Paste a public GitHub repository URL and we will clone it, build it with
          Railpack, run it in Docker, and expose it behind Caddy.
        </p>

        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault()

            if (!gitUrl.trim()) {
              return
            }

            deploymentMutation.mutate(gitUrl.trim())
          }}
        >
          <div>
            <label className="field-label" htmlFor="git-url">
              Git repository URL
            </label>
            <input
              id="git-url"
              className="text-input"
              type="url"
              placeholder="https://github.com/your-org/your-app"
              value={gitUrl}
              onChange={(event) => setGitUrl(event.target.value)}
            />
          </div>

          <button
            className="primary-button"
            type="submit"
            disabled={deploymentMutation.isPending || !gitUrl.trim()}
          >
            {deploymentMutation.isPending ? 'Starting deployment...' : 'Deploy repository'}
          </button>

          {deploymentMutation.isError ? (
            <p className="error-text">{deploymentMutation.error.message}</p>
          ) : null}

          <p className="helper-note">
            Try the bundled sample app first once the stack is up, then switch to any
            other public repository you want to test.
          </p>
        </form>
      </div>
    </div>
  )
}
