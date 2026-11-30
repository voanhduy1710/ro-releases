import { isNewer } from './compare-versions.ts'
import { githubHeaders, releaseApi, type AvailableUpdate, type Fetch, type ReleaseConfig, type UpdateSource } from './update-source.ts'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const positiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** Only published stable APKs are candidates. API responses are untrusted data, including the release notes. */
export function createGithubReleaseSource(fetchImpl: Fetch, config: ReleaseConfig): UpdateSource {
  return {
    async check(installed, signal) {
      if (!config.owner || !config.repo) throw new Error('updates are not configured for this build')
      let response: Response
      try {
        response = await fetchImpl(`${releaseApi(config)}?per_page=10`, { headers: githubHeaders(config.token), signal })
      } catch {
        throw new Error('network unavailable')
      }
      if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
        throw new Error('GitHub update rate limit reached; try again later. Unauthenticated checks are limited to 60 requests per hour.')
      }
      if (response.status === 401 || response.status === 403) throw new Error(config.token ? 'token rejected' : 'GitHub update access denied; try again later')
      if (!response.ok) throw new Error(`server returned HTTP ${response.status}`)
      const rows: unknown = await response.json().catch(() => null)
      if (!Array.isArray(rows)) throw new Error('invalid release response')
      let best: AvailableUpdate | null = null
      for (const row of rows) {
        if (!record(row) || row.draft !== false || row.prerelease === true || typeof row.tag_name !== 'string' || !row.tag_name.startsWith('v')) continue
        const version = row.tag_name.slice(1)
        if (!isNewer(version, best?.version ?? installed) || !Array.isArray(row.assets)) continue
        const apk = row.assets.find((asset: unknown) => record(asset) && typeof asset.name === 'string' && asset.name.endsWith('.apk') && positiveInt(asset.id) && positiveInt(asset.size) && asset.state === 'uploaded') as Record<string, unknown> | undefined
        if (apk === undefined) continue
        best = { kind: 'available', version, assetId: apk.id as number, sizeBytes: apk.size as number, notes: typeof row.body === 'string' ? row.body : '' }
      }
      return best ?? { kind: 'current' }
    }
  }
}
