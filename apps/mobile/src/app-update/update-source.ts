export type AvailableUpdate = { kind: 'available'; version: string; assetId: number; sizeBytes: number; notes: string }
export type UpdateCheck = { kind: 'current' } | AvailableUpdate
export interface UpdateSource {
  check(installed: string, signal: AbortSignal): Promise<UpdateCheck>
}

export interface ReleaseConfig { owner: string; repo: string; token: string }
export type Fetch = typeof fetch

export function releaseApi(config: Pick<ReleaseConfig, 'owner' | 'repo'>): string {
  return `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/releases`
}

export function githubHeaders(token: string, accept = 'application/vnd.github+json'): Record<string, string> {
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' }
}
