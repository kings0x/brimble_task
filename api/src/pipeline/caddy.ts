import type { AppConfig } from '../types.js'

export async function registerRoute(
  deploymentId: string,
  port: number,
  config: AppConfig,
): Promise<string> {
  const pathPrefix = `/app-${deploymentId}`
  const response = await fetch(`${config.caddyAdminUrl}/config/apps/http/servers/srv0/routes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: config.caddyAdminUrl,
    },
    body: JSON.stringify({
      '@id': `deployment-${deploymentId}`,
      match: [
        {
          path: [pathPrefix, `${pathPrefix}/*`],
        },
      ],
      handle: [
        {
          handler: 'subroute',
          routes: [
            {
              handle: [
                {
                  handler: 'rewrite',
                  strip_path_prefix: pathPrefix,
                },
                {
                  handler: 'reverse_proxy',
                  upstreams: [
                    {
                      dial: `host.docker.internal:${port}`,
                    },
                  ],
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

  return new URL(`${pathPrefix}/`, config.deployBaseUrl).toString()
}
