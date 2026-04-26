import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { createDeployment, getDeployments } from '../api/client'
import { CreateModal } from '../components/CreateModal'
import { DeployList } from '../components/DeployList'
import { LogPanelOverlay } from '../components/LogPanelOverlay'
import type { Deployment } from '../types'

function isActiveDeployment(deployment: Deployment): boolean {
  return (
    deployment.status === 'pending' ||
    deployment.status === 'building' ||
    deployment.status === 'deploying'
  )
}

function Topbar({ onCreateClick }: { onCreateClick(): void }) {
  return (
    <div className="topbar">
      <div className="topbar-left">
        <div className="workspace-avatar">K</div>
        <button className="breadcrumb-btn" type="button">
          Kings0x
        </button>
        <div className="breadcrumb-sep">/</div>
        <button className="breadcrumb-btn" type="button">
          Synod
        </button>
      </div>

      <div className="topbar-right">
        <div className="topbar-search-full">
          <span>Search deployments</span>
          <kbd>
            <span>⌘</span>
            <span>K</span>
          </kbd>
        </div>
        <button className="btn-primary" type="button" onClick={onCreateClick}>
          <span>+</span>
          <span>Create</span>
        </button>
      </div>
    </div>
  )
}

interface TabbarProps {
  canRedeploy: boolean
  canVisit: boolean
  isRedeploying: boolean
  onDeleteClick(): void
  onRedeployClick(): void
  onVisitClick(): void
}

function Tabbar({
  canRedeploy,
  canVisit,
  isRedeploying,
  onDeleteClick,
  onRedeployClick,
  onVisitClick,
}: TabbarProps) {
  return (
    <div className="tabbar">
      <div className="tabs">
        <div className="tab">Project details</div>
        <div className="tab">Secrets</div>
        <div className="tab active">Deployment history</div>
      </div>

      <div className="tabbar-actions">
        <button
          className="btn-outline"
          type="button"
          onClick={onRedeployClick}
          disabled={!canRedeploy || isRedeploying}
          style={!canRedeploy ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
        >
          {isRedeploying ? 'Redeploying...' : 'Redeploy'}
        </button>
        <button
          className="btn-outline"
          type="button"
          onClick={onVisitClick}
          disabled={!canVisit}
          style={!canVisit ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
        >
          Visit site
        </button>
        <button className="icon-btn icon-btn-danger" type="button" onClick={onDeleteClick}>
          Delete
        </button>
      </div>
    </div>
  )
}

interface DeleteConfirmModalProps {
  onClose(): void
  onConfirm(): void
}

function DeleteConfirmModal({ onClose, onConfirm }: DeleteConfirmModalProps) {
  return (
    <div className="confirm-overlay" onClick={onClose}>
      <div className="confirm-modal" onClick={(event) => event.stopPropagation()}>
        <div className="confirm-title">Delete project?</div>
        <div className="confirm-body">
          This action is visual-only in the current dashboard migration. No backend
          delete API exists yet, so this dialog only confirms the UI flow.
        </div>
        <div className="confirm-actions">
          <button className="confirm-cancel" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="confirm-delete" type="button" onClick={onConfirm}>
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

export function IndexRoute() {
  const queryClient = useQueryClient()
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showLogPanel, setShowLogPanel] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const deploymentsQuery = useQuery({
    queryKey: ['deployments'],
    queryFn: getDeployments,
    refetchInterval: (query) =>
      query.state.data?.some((deployment) => isActiveDeployment(deployment)) ? 2000 : false,
  })

  const firstDeployment = deploymentsQuery.data?.[0] ?? null
  const firstRunningDeployment = useMemo(
    () => deploymentsQuery.data?.find((deployment) => deployment.status === 'running') ?? null,
    [deploymentsQuery.data],
  )

  const redeployMutation = useMutation({
    mutationFn: createDeployment,
    onSuccess: async (deployment) => {
      await queryClient.invalidateQueries({ queryKey: ['deployments'] })
      setSelectedDeploymentId(deployment.id)
      setShowLogPanel(true)
    },
  })

  function handleRedeploy() {
    if (!firstDeployment || redeployMutation.isPending) {
      return
    }

    redeployMutation.mutate(firstDeployment.git_url)
  }

  function handleVisit() {
    if (!firstRunningDeployment?.url) {
      return
    }

    window.open(firstRunningDeployment.url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: '#0e0e0e',
        fontFamily: "'Inter', sans-serif",
        color: '#e4e4e4',
      }}
    >
      <Topbar onCreateClick={() => setShowCreateModal(true)} />
      <Tabbar
        canRedeploy={Boolean(firstDeployment)}
        canVisit={Boolean(firstRunningDeployment?.url)}
        isRedeploying={redeployMutation.isPending}
        onDeleteClick={() => setShowDeleteConfirm(true)}
        onRedeployClick={handleRedeploy}
        onVisitClick={handleVisit}
      />

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <DeployList
          selectedDeploymentId={selectedDeploymentId}
          onSelect={setSelectedDeploymentId}
          onLogOpen={(deploymentId) => {
            setSelectedDeploymentId(deploymentId)
            setShowLogPanel(true)
          }}
        />
      </div>

      {showCreateModal ? (
        <CreateModal
          onClose={() => setShowCreateModal(false)}
          onDeployed={(deploymentId) => {
            setShowCreateModal(false)
            setShowLogPanel(true)
            setSelectedDeploymentId(deploymentId)
          }}
        />
      ) : null}

      {showLogPanel && selectedDeploymentId ? (
        <LogPanelOverlay
          deploymentId={selectedDeploymentId}
          onClose={() => setShowLogPanel(false)}
        />
      ) : null}

      {showDeleteConfirm ? (
        <DeleteConfirmModal
          onClose={() => setShowDeleteConfirm(false)}
          onConfirm={() => setShowDeleteConfirm(false)}
        />
      ) : null}
    </div>
  )
}
