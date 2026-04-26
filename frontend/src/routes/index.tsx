import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getProject, getProjectDeployments, getProjects, redeployProject } from '../api/client'
import { CreateModal } from '../components/CreateModal'
import { DeployList } from '../components/DeployList'
import { LogPanelOverlay } from '../components/LogPanelOverlay'
import type { Deployment, Project, ProjectSummary } from '../types'

type ProjectTab = 'details' | 'secrets' | 'deployments'

function isActiveDeployment(deployment: Deployment): boolean {
  return (
    deployment.status === 'pending' ||
    deployment.status === 'building' ||
    deployment.status === 'deploying'
  )
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts

  if (diff < 60_000) {
    return 'just now'
  }

  if (diff < 3_600_000) {
    return `${Math.floor(diff / 60_000)}m ago`
  }

  if (diff < 86_400_000) {
    return `${Math.floor(diff / 3_600_000)}h ago`
  }

  return `${Math.floor(diff / 86_400_000)}d ago`
}

function getProjectStatus(summary: ProjectSummary | null): string {
  if (!summary?.latest_status) {
    return 'No deployments yet'
  }

  switch (summary.latest_status) {
    case 'pending':
      return 'Pending'
    case 'building':
      return 'Building'
    case 'deploying':
      return 'Deploying'
    case 'running':
      return 'Active'
    case 'failed':
      return 'Failed'
    default:
      return summary.latest_status
  }
}

function Topbar({
  currentProject,
  onCreateClick,
  onGoWorkspace,
}: {
  currentProject: ProjectSummary | null
  onCreateClick(): void
  onGoWorkspace(): void
}) {
  return (
    <div className="topbar">
      <div className="topbar-left">
        <div className="workspace-avatar">K</div>
        <button className="breadcrumb-btn" type="button" onClick={onGoWorkspace}>
          Kingsley's Workspace
        </button>
        {currentProject ? (
          <>
            <div className="breadcrumb-sep">/</div>
            <button className="breadcrumb-btn" type="button">
              {currentProject.name}
            </button>
          </>
        ) : null}
      </div>

      <div className="topbar-right">
        <div className="topbar-search-full">
          <span>
            {currentProject ? 'Search this project' : 'Search workspace projects'}
          </span>
          <kbd>
            <span>Ctrl</span>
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

function WorkspaceView({
  errorMessage,
  isLoading,
  projects,
  onOpenProject,
}: {
  errorMessage: string | null
  isLoading: boolean
  projects: ProjectSummary[]
  onOpenProject(projectId: string): void
}) {
  return (
    <div className="main" style={{ paddingTop: '28px' }}>
      <div className="workspace-header">
        <div>
          <div className="page-title" style={{ marginBottom: '2px' }}>
            Projects
          </div>
          <div className="workspace-subtitle">Manage and deploy your projects</div>
        </div>
      </div>

      {isLoading ? (
        <div className="empty-state-card">
          <div className="empty-state-title">Loading projects</div>
          <div className="empty-state-body">Reading your workspace project list now.</div>
        </div>
      ) : errorMessage ? (
        <div className="empty-state-card">
          <div className="empty-state-title">Could not load projects</div>
          <div className="empty-state-body">{errorMessage}</div>
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state-card">
          <div className="empty-state-title">No projects yet</div>
          <div className="empty-state-body">
            Create a project and its first deployment will appear here.
          </div>
        </div>
      ) : (
        <div className="projects-grid">
          {projects.map((project) => (
            <div
              key={project.id}
              className="project-card"
              onClick={() => onOpenProject(project.id)}
            >
              <div className="project-card-preview">
                <div className="project-card-preview-bars">
                  <div className="preview-bar-left" />
                  <div className="preview-bar-right" />
                </div>
                <span className="preview-no-ss">No screenshot available yet.</span>
              </div>
              <div className="project-card-footer">
                <div>
                  <div className="project-card-name">{project.name}</div>
                  <div className="project-card-meta">
                    {project.deployment_count} deployment
                    {project.deployment_count === 1 ? '' : 's'} | {getProjectStatus(project)}
                  </div>
                </div>
                <div className="project-card-view">
                  {project.latest_url ? 'View live' : 'Open project'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ProjectTabbar({
  activeTab,
  canRedeploy,
  canVisit,
  isRedeploying,
  onRedeployClick,
  onSelectTab,
  onVisitClick,
}: {
  activeTab: ProjectTab
  canRedeploy: boolean
  canVisit: boolean
  isRedeploying: boolean
  onRedeployClick(): void
  onSelectTab(tab: ProjectTab): void
  onVisitClick(): void
}) {
  return (
    <div className="tabbar">
      <div className="tabs">
        <button
          className={`tab${activeTab === 'details' ? ' active' : ''}`}
          type="button"
          onClick={() => onSelectTab('details')}
        >
          Project details
        </button>
        <button
          className={`tab${activeTab === 'secrets' ? ' active' : ''}`}
          type="button"
          onClick={() => onSelectTab('secrets')}
        >
          Secrets
        </button>
        <button
          className={`tab${activeTab === 'deployments' ? ' active' : ''}`}
          type="button"
          onClick={() => onSelectTab('deployments')}
        >
          Deployment history
        </button>
      </div>

      <div className="tabbar-actions">
        <button
          className="btn-outline"
          type="button"
          onClick={onRedeployClick}
          disabled={!canRedeploy || isRedeploying}
        >
          {isRedeploying ? 'Redeploying...' : 'Redeploy'}
        </button>
        <button className="btn-outline" type="button" onClick={onVisitClick} disabled={!canVisit}>
          Visit site
        </button>
      </div>
    </div>
  )
}

function ProjectDetailsView({
  deployments,
  project,
  projectSummary,
  onOpenDeployment,
  onShowHistory,
  onVisitLive,
}: {
  deployments: Deployment[]
  project: Project
  projectSummary: ProjectSummary | null
  onOpenDeployment(deploymentId: string): void
  onShowHistory(): void
  onVisitLive(): void
}) {
  const latestDeployment = deployments[0] ?? null

  return (
    <div className="detail-main">
      <div className="detail-preview-wrap">
        <div className="detail-preview">
          <div className="detail-preview-mac">
            <div className="mac-dot mac-red" />
            <div className="mac-dot mac-yellow" />
            <div className="mac-dot mac-green" />
          </div>
          <div className="detail-preview-inner">
            <span className="preview-no-ss-lg">No screenshot available yet.</span>
          </div>
        </div>
        <div className="detail-preview-label">
          <div className="detail-preview-label-name">{project.name}</div>
          <button
            className="detail-view-live"
            type="button"
            onClick={onVisitLive}
            disabled={!projectSummary?.latest_url}
          >
            View live
          </button>
        </div>
      </div>

      <div className="detail-body">
        <div className="detail-card">
          <div className="detail-card-header">
            <div className="detail-card-title">Project meta</div>
          </div>
          <div className="detail-meta-row">
            <div className="detail-meta-label">Last updated</div>
            <div className="detail-meta-value">{relativeTime(project.updated_at)}</div>
          </div>
          <div className="detail-meta-row">
            <div className="detail-meta-label">Project status</div>
            <div className="detail-meta-value">
              <span className="badge-active">
                <span className="badge-dot" />
                {getProjectStatus(projectSummary).toUpperCase()}
              </span>
            </div>
          </div>
          <div className="detail-meta-row">
            <div className="detail-meta-label">Build cache enabled</div>
            <div className="detail-meta-value">Yes</div>
          </div>
          <div className="detail-meta-row">
            <div className="detail-meta-label">Repository</div>
            <div className="detail-meta-value">
              <a href={project.git_url} target="_blank" rel="noreferrer">
                {project.git_url}
              </a>
            </div>
          </div>
        </div>

        <div className="detail-card">
          <div className="detail-card-header">
            <div className="detail-card-title">Deployments</div>
            <button className="detail-card-link" type="button" onClick={onShowHistory}>
              See all
            </button>
          </div>
          <div className="deploy-items-list">
            {deployments.length === 0 ? (
              <div className="detail-empty">No deployments for this project yet.</div>
            ) : (
              deployments.slice(0, 4).map((deployment) => (
                <button
                  key={deployment.id}
                  className="deploy-item"
                  type="button"
                  onClick={() => onOpenDeployment(deployment.id)}
                >
                  <div
                    className={`deploy-item-dot${
                      deployment.status === 'failed'
                        ? ' failed'
                        : deployment.status === 'running'
                          ? ''
                          : ' pending'
                    }`}
                  />
                  <div className="deploy-item-info">
                    <div className="deploy-item-name">
                      {deployment.status === 'running'
                        ? 'Successful deployment'
                        : deployment.status === 'failed'
                          ? 'Failed deployment'
                          : 'Deployment in progress'}
                    </div>
                    <div className="deploy-item-time">{relativeTime(deployment.created_at)}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="detail-domains">
        <div className="domains-card">
          <div className="domains-header">
            <div className="domains-title">Project domains</div>
            <div className="domains-desc">
              This is the default domain you can use to view your deployed project.
            </div>
          </div>
          <div className="domain-row">
            <div className="domain-left">
              <div className="domain-default-dot" />
              <span>
                {latestDeployment?.url ?? 'Deployment URL will appear after a successful run.'}
              </span>
              <span className="domain-default-tag">Default</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SecretsView({ project }: { project: Project }) {
  return (
    <div className="main" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div className="page-title" style={{ marginBottom: '6px' }}>
        Secrets
      </div>
      <div className="page-subtitle">
        Manage environment variables and secrets for {project.name}.
      </div>
      <div className="secrets-empty">
        <div className="secrets-empty-title">No secrets yet</div>
        <div className="secrets-empty-sub">
          Add environment variables for {project.git_url} when secret support lands.
        </div>
      </div>
    </div>
  )
}

export function IndexRoute() {
  const queryClient = useQueryClient()
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<ProjectTab>('details')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showLogPanel, setShowLogPanel] = useState(false)

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
    refetchInterval: (query) =>
      query.state.data?.some(
        (project) =>
          project.latest_status === 'pending' ||
          project.latest_status === 'building' ||
          project.latest_status === 'deploying',
      )
        ? 2000
        : false,
  })

  const currentProjectSummary = useMemo(
    () =>
      selectedProjectId
        ? projectsQuery.data?.find((project) => project.id === selectedProjectId) ?? null
        : null,
    [projectsQuery.data, selectedProjectId],
  )

  const projectQuery = useQuery({
    queryKey: ['project', selectedProjectId],
    queryFn: () => getProject(selectedProjectId as string),
    enabled: Boolean(selectedProjectId),
  })

  const projectDeploymentsQuery = useQuery({
    queryKey: ['project-deployments', selectedProjectId],
    queryFn: () => getProjectDeployments(selectedProjectId as string),
    enabled: Boolean(selectedProjectId),
    refetchInterval: (query) =>
      query.state.data?.some((deployment) => isActiveDeployment(deployment)) ? 2000 : false,
  })

  const runningDeployment = useMemo(
    () =>
      projectDeploymentsQuery.data?.find((deployment) => deployment.status === 'running') ?? null,
    [projectDeploymentsQuery.data],
  )

  useEffect(() => {
    if (!selectedProjectId) {
      return
    }

    if (!projectsQuery.data?.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(null)
      setSelectedDeploymentId(null)
      setActiveTab('details')
    }
  }, [projectsQuery.data, selectedProjectId])

  useEffect(() => {
    if (!projectDeploymentsQuery.data?.length) {
      return
    }

    if (!selectedDeploymentId) {
      setSelectedDeploymentId(projectDeploymentsQuery.data[0].id)
      return
    }

    if (
      !projectDeploymentsQuery.data.some(
        (deployment) => deployment.id === selectedDeploymentId,
      )
    ) {
      setSelectedDeploymentId(projectDeploymentsQuery.data[0].id)
    }
  }, [projectDeploymentsQuery.data, selectedDeploymentId])

  const redeployMutation = useMutation({
    mutationFn: redeployProject,
    onSuccess: async (deployment) => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
      await queryClient.invalidateQueries({
        queryKey: ['project-deployments', deployment.project_id],
      })
      setSelectedDeploymentId(deployment.id)
      setActiveTab('deployments')
      setShowLogPanel(true)
    },
  })

  function handleVisitLive() {
    if (!runningDeployment?.url) {
      return
    }

    window.open(runningDeployment.url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="app-shell">
      <Topbar
        currentProject={currentProjectSummary}
        onCreateClick={() => setShowCreateModal(true)}
        onGoWorkspace={() => setSelectedProjectId(null)}
      />

      {selectedProjectId && projectQuery.isLoading ? (
        <div className="main">
          <div style={{ color: '#666' }}>Loading project...</div>
        </div>
      ) : selectedProjectId && projectQuery.data ? (
        <>
          <ProjectTabbar
            activeTab={activeTab}
            canRedeploy={Boolean(selectedProjectId)}
            canVisit={Boolean(runningDeployment?.url)}
            isRedeploying={redeployMutation.isPending}
            onRedeployClick={() => {
              if (!selectedProjectId || redeployMutation.isPending) {
                return
              }

              redeployMutation.mutate(selectedProjectId)
            }}
            onSelectTab={setActiveTab}
            onVisitClick={handleVisitLive}
          />

          {activeTab === 'details' ? (
            <ProjectDetailsView
              deployments={projectDeploymentsQuery.data ?? []}
              project={projectQuery.data}
              projectSummary={currentProjectSummary}
              onOpenDeployment={(deploymentId) => {
                setSelectedDeploymentId(deploymentId)
                setShowLogPanel(true)
              }}
              onShowHistory={() => setActiveTab('deployments')}
              onVisitLive={handleVisitLive}
            />
          ) : null}

          {activeTab === 'secrets' ? <SecretsView project={projectQuery.data} /> : null}

          {activeTab === 'deployments' ? (
            <DeployList
              projectId={selectedProjectId}
              selectedDeploymentId={selectedDeploymentId}
              onSelect={setSelectedDeploymentId}
              onLogOpen={(deploymentId) => {
                setSelectedDeploymentId(deploymentId)
                setShowLogPanel(true)
              }}
            />
          ) : null}
        </>
      ) : (
        <WorkspaceView
          errorMessage={projectsQuery.isError ? projectsQuery.error.message : null}
          isLoading={projectsQuery.isLoading}
          projects={projectsQuery.data ?? []}
          onOpenProject={(projectId) => {
            setSelectedProjectId(projectId)
            setActiveTab('details')
          }}
        />
      )}

      {showCreateModal ? (
        <CreateModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(projectId, deploymentId) => {
            setShowCreateModal(false)
            setSelectedProjectId(projectId)
            setSelectedDeploymentId(deploymentId)
            setActiveTab('deployments')
            setShowLogPanel(true)
          }}
        />
      ) : null}

      {showLogPanel && selectedDeploymentId ? (
        <LogPanelOverlay
          deploymentId={selectedDeploymentId}
          onClose={() => setShowLogPanel(false)}
        />
      ) : null}
    </div>
  )
}
