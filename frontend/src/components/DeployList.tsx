import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getDeployments } from '../api/client'
import type { Deployment } from '../types'
import { DeployCard } from './DeployCard'

interface DeployListProps {
  selectedDeploymentId: string | null
  onSelect(deploymentId: string | null): void
}

function isActiveDeployment(deployment: Deployment): boolean {
  return deployment.status === 'pending' || deployment.status === 'building' || deployment.status === 'deploying'
}

export function DeployList({ selectedDeploymentId, onSelect }: DeployListProps) {
  const deploymentsQuery = useQuery({
    queryKey: ['deployments'],
    queryFn: getDeployments,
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

  return (
    <div className="panel">
      <div className="panel-inner">
        <h2 className="panel-title">Deployments</h2>
        <p className="panel-copy">
          Newest deployments appear first. Active deployments poll every two seconds
          so status changes and live URLs surface automatically.
        </p>

        {deploymentsQuery.isLoading ? (
          <div className="loading-state">Loading deployments...</div>
        ) : null}

        {deploymentsQuery.isError ? (
          <p className="error-text">{deploymentsQuery.error.message}</p>
        ) : null}

        {!deploymentsQuery.isLoading &&
        !deploymentsQuery.isError &&
        deploymentsQuery.data?.length === 0 ? (
          <div className="empty-state">
            No deployments yet. Submit a repository above to start the first pipeline run.
          </div>
        ) : null}

        <div className="deployment-list">
          {deploymentsQuery.data?.map((deployment) => (
            <DeployCard
              key={deployment.id}
              deployment={deployment}
              isSelected={deployment.id === selectedDeploymentId}
              onSelect={(deploymentId) => onSelect(deploymentId || null)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
