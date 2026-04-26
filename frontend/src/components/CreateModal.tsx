import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { createDeployment } from '../api/client'

interface CreateModalProps {
  onClose(): void
  onDeployed(deploymentId: string): void
}

export function CreateModal({ onClose, onDeployed }: CreateModalProps) {
  const queryClient = useQueryClient()
  const [gitUrl, setGitUrl] = useState('')
  const [projectName, setProjectName] = useState('')
  const [selectedFolder, setSelectedFolder] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: createDeployment,
    onSuccess: async (deployment) => {
      await queryClient.invalidateQueries({ queryKey: ['deployments'] })
      onDeployed(deployment.id)
    },
  })

  async function handleDeploy() {
    const trimmedGitUrl = gitUrl.trim()

    if (!trimmedGitUrl) {
      setLocalError(
        selectedFolder
          ? 'Folder import is UI-only in this migration. Paste a GitHub repository URL to deploy.'
          : 'Paste a GitHub repository URL to start a deployment.',
      )
      return
    }

    setLocalError(null)
    mutation.mutate(trimmedGitUrl)
  }

  return (
    <div className="modal-overlay open" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">New Project</div>
          <button className="modal-close" type="button" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal-divider" />
        <div className="modal-body">
          <div className="modal-label">Project name</div>
          <input
            className="modal-input"
            placeholder="my-awesome-project"
            value={projectName}
            onChange={(event) => {
              setProjectName(event.target.value)
              setLocalError(null)
            }}
            style={{ marginBottom: '14px' }}
          />
          <div className="modal-label">GitHub repository URL</div>
          <input
            className="modal-input"
            type="url"
            placeholder="https://github.com/username/repo"
            value={gitUrl}
            onChange={(event) => {
              setGitUrl(event.target.value)
              setLocalError(null)
            }}
          />
          <div className="modal-or">
            <div className="modal-or-line" />
            or
            <div className="modal-or-line" />
          </div>
          <button
            className="modal-folder-btn"
            type="button"
            onClick={() => {
              setSelectedFolder((current) => !current)
              setLocalError(null)
            }}
          >
            {selectedFolder ? '📁 Folder selected (UI only)' : '📁 Select folder from your system'}
          </button>
        </div>
        <div className="modal-footer">
          <button className="modal-btn-cancel" type="button" onClick={onClose}>
            Cancel
          </button>
          {(gitUrl.trim() || projectName.trim()) && (
            <button
              className="modal-btn-deploy"
              type="button"
              onClick={handleDeploy}
              disabled={mutation.isPending}
            >
              ↓ {mutation.isPending ? 'Deploying...' : 'Deploy'}
            </button>
          )}
        </div>
        {mutation.isError ? (
          <p style={{ color: '#f87171', padding: '0 20px 12px', fontSize: '13px' }}>
            {mutation.error.message}
          </p>
        ) : null}
        {localError ? (
          <p style={{ color: '#f87171', padding: '0 20px 12px', fontSize: '13px' }}>
            {localError}
          </p>
        ) : null}
      </div>
    </div>
  )
}
