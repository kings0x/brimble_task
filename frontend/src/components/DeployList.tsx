import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getProjectDeployments } from '../api/client'
import type { Deployment } from '../types'
import { DeployCard } from './DeployCard'

interface DeployListProps {
  projectId: string
  selectedDeploymentId: string | null
  onLogOpen(deploymentId: string): void
  onSelect(deploymentId: string | null): void
}

function isActiveDeployment(deployment: Deployment): boolean {
  return (
    deployment.status === 'pending' ||
    deployment.status === 'building' ||
    deployment.status === 'deploying'
  )
}

export function DeployList({
  projectId,
  selectedDeploymentId,
  onLogOpen,
  onSelect,
}: DeployListProps) {
  const [search, setSearch] = useState('')

  const deploymentsQuery = useQuery({
    queryKey: ['project-deployments', projectId],
    queryFn: () => getProjectDeployments(projectId),
    refetchInterval: (query) =>
      query.state.data?.some((deployment) => isActiveDeployment(deployment)) ? 2000 : false,
  })

  useEffect(() => {
    if (!deploymentsQuery.data?.length) {
      return
    }

    if (!selectedDeploymentId) {
      onSelect(deploymentsQuery.data[0].id)
      return
    }

    if (!deploymentsQuery.data.some((deployment) => deployment.id === selectedDeploymentId)) {
      onSelect(deploymentsQuery.data[0].id)
    }
  }, [deploymentsQuery.data, onSelect, selectedDeploymentId])

  const filteredDeployments = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()

    if (!normalizedSearch) {
      return deploymentsQuery.data ?? []
    }

    return (deploymentsQuery.data ?? []).filter(
      (deployment) =>
        deployment.git_url.toLowerCase().includes(normalizedSearch) ||
        deployment.status.toLowerCase().includes(normalizedSearch),
    )
  }, [deploymentsQuery.data, search])

  return (
    <div className="main" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      <div className="page-title">Deployment history</div>
      <div className="page-subtitle">
        View the deployment history for this project including status, duration and
        all deployment details.
      </div>
      <div className="filters">
        <div className="search-wrap">
          <span className="search-icon">🔍</span>
          <input
            className="search-input"
            placeholder="Search by git URL or status..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <button className="filter-btn" type="button">
          Production ▾
        </button>
        <button className="filter-btn" type="button">
          Status ▾
        </button>
      </div>
      {deploymentsQuery.isLoading ? (
        <div style={{ color: '#555', fontSize: '13px' }}>Loading deployments...</div>
      ) : null}
      {deploymentsQuery.isError ? (
        <p style={{ color: '#f87171', fontSize: '13px' }}>
          {deploymentsQuery.error.message}
        </p>
      ) : null}
      {deploymentsQuery.data?.length === 0 ? (
        <div style={{ color: '#555', fontSize: '13px', padding: '20px 0' }}>
          No deployments yet for this project. Redeploy to create the next run.
        </div>
      ) : null}
      <div>
        {filteredDeployments.map((deployment) => (
          <DeployCard
            key={deployment.id}
            deployment={deployment}
            isSelected={deployment.id === selectedDeploymentId}
            onLogOpen={onLogOpen}
            onSelect={(deploymentId) => onSelect(deploymentId || null)}
          />
        ))}
      </div>
    </div>
  )
}
