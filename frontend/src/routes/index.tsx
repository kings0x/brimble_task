import { useState } from 'react'

import { DeployForm } from '../components/DeployForm'
import { DeployList } from '../components/DeployList'

export function IndexRoute() {
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string | null>(null)

  return (
    <main className="page-shell">
      <div className="page-grid">
        <section className="hero">
          <span className="eyebrow">Mini Brimble</span>

          <div className="hero-copy">
            <h1 className="hero-title">Deploy from a Git URL. Watch the pipeline live.</h1>
            <p className="hero-subtitle">
              This stack clones a repository, builds it with Railpack, starts the
              resulting image in Docker, and hot-registers a route in Caddy while the
              browser streams the build output over SSE.
            </p>
          </div>

          <div className="hero-stats">
            <div className="hero-stat">
              <span className="hero-stat-label">Ingress</span>
              <span className="hero-stat-value">Caddy</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-label">Builder</span>
              <span className="hero-stat-value">Railpack</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-label">Logs</span>
              <span className="hero-stat-value">Live SSE</span>
            </div>
          </div>
        </section>

        <section className="content-grid">
          <DeployForm onCreated={setSelectedDeploymentId} />
          <DeployList
            selectedDeploymentId={selectedDeploymentId}
            onSelect={setSelectedDeploymentId}
          />
        </section>
      </div>
    </main>
  )
}
