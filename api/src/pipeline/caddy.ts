import type { AppConfig } from '../types.js'

function isIpAddress(hostname: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':')
}

function getDeploymentHostname(
  deploymentId: string,
  deployBaseUrl: string,
): string | null {
  const baseUrl = new URL(deployBaseUrl)

  if (isIpAddress(baseUrl.hostname)) {
    return null
  }

  return `app-${deploymentId}.${baseUrl.hostname}`
}

export async function registerRoute(
  deploymentId: string,
  port: number,
  config: AppConfig,
): Promise<string> {
  const pathPrefix = `/app-${deploymentId}`
  const deploymentHostname = getDeploymentHostname(deploymentId, config.deployBaseUrl)
  const upstream = {
    dial: `host.docker.internal:${port}`,
  }
  const response = await fetch(`${config.caddyAdminUrl}/config/apps/http/servers/srv0/routes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: config.caddyAdminUrl,
    },
    body: JSON.stringify({
      '@id': `deployment-${deploymentId}`,
      match: [
        ...(deploymentHostname
          ? [
              {
                host: [deploymentHostname],
              },
            ]
          : []),
        {
          path: [pathPrefix, `${pathPrefix}/*`],
        },
      ],
      handle: [
        {
          handler: 'subroute',
          routes: [
            ...(deploymentHostname
              ? [
                  {
                    match: [
                      {
                        host: [deploymentHostname],
                      },
                    ],
                    handle: [
                      {
                        handler: 'reverse_proxy',
                        upstreams: [upstream],
                      },
                    ],
                  },
                ]
              : []),
            {
              match: [
                {
                  path: [pathPrefix, `${pathPrefix}/*`],
                },
              ],
              handle: [
                {
                  handler: 'rewrite',
                  strip_path_prefix: pathPrefix,
                },
                {
                  handler: 'reverse_proxy',
                  upstreams: [upstream],
                },
              ],
            },
          ],
        },
      ],
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Caddy route registration failed (${response.status}): ${errorText}`)
  }

  if (deploymentHostname) {
    const deploymentUrl = new URL(config.deployBaseUrl)
    deploymentUrl.hostname = deploymentHostname
    deploymentUrl.pathname = '/'
    return deploymentUrl.toString()
  }

  return new URL(`${pathPrefix}/`, config.deployBaseUrl).toString()
}
