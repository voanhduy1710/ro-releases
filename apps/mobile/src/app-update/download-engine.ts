import { isReleaseVersion } from './compare-versions.ts'
import { githubHeaders, releaseApi, type AvailableUpdate, type ReleaseConfig } from './update-source.ts'

export interface DownloadDeps {
  config: ReleaseConfig
  cacheUri: string
  download(url: string, path: string, headers: Record<string, string>, progress: (fraction: number) => void): Promise<{ status: number; uri: string }>
  redirect(url: string, headers: Record<string, string>): Promise<string | null>
  size(uri: string): Promise<number>
  remove(uri: string): Promise<void>
}

/** Direct authenticated download first; storage hosts rejecting forwarded auth get a signed URL with no auth. */
export function createApkDownloader(deps: DownloadDeps) {
  return async (update: AvailableUpdate, onProgress: (fraction: number) => void): Promise<string> => {
    if (!isReleaseVersion(update.version) || !Number.isSafeInteger(update.assetId) || update.assetId <= 0 || !Number.isSafeInteger(update.sizeBytes) || update.sizeBytes <= 0) throw new Error('Invalid update asset')
    if (!deps.config.owner || !deps.config.repo) throw new Error('Updates are not configured for this build')
    const path = `${deps.cacheUri}ro-idle-${update.version}.apk`
    const url = `${releaseApi(deps.config)}/assets/${update.assetId}`
    const headers = githubHeaders(deps.config.token, 'application/octet-stream')
    const progress = (value: number): void => onProgress(Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)
    try {
      await deps.remove(path)
      let result = await deps.download(url, path, headers, progress)
      if (result.status === 400) {
        await deps.remove(path)
        const location = await deps.redirect(url, headers)
        if (location === null || !location.startsWith('https://')) throw new Error('Download redirect was unavailable or invalid')
        result = await deps.download(location, path, {}, progress)
      }
      if (result.status !== 200) throw new Error(`Download failed: HTTP ${result.status}`)
      if ((await deps.size(path)) !== update.sizeBytes) throw new Error('Download size differs from the release; try again')
      progress(1)
      return path
    } catch (error) {
      await deps.remove(path).catch(() => undefined)
      // Do not expose transport errors: they can contain bearer headers or signed URLs.
      if (error instanceof Error && /^(Download (failed: HTTP \d+|size differs|redirect was))/.test(error.message)) throw error
      throw new Error('Download failed; check your connection and try again')
    }
  }
}
