import { describe, expect, it } from 'vitest'
import { createApkDownloader, type DownloadDeps } from './download-engine.ts'
import { installUpdate } from './install-update.ts'

const update = { kind: 'available', version: '0.2.0', assetId: 42, sizeBytes: 100, notes: '' } as const
function rig(options: { status?: number; size?: number; fail?: boolean; token?: string } = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const removed: string[] = []
  const deps: DownloadDeps = {
    config: { owner: 'owner', repo: 'private', token: options.token ?? 'test-token' }, cacheUri: 'file:///cache/',
    download: async (url, path, headers, progress) => {
      calls.push({ url, headers })
      if (options.fail) throw new Error('network failure')
      progress(1)
      return { status: calls.length === 1 ? (options.status ?? 200) : 200, uri: path }
    },
    size: async () => options.size ?? 100,
    remove: async (uri) => { removed.push(uri) },
    redirect: async () => 'https://release-assets.githubusercontent.com/signed-download'
  }
  return { download: createApkDownloader(deps), calls, removed }
}

describe('APK download', () => {
  it('downloads a public asset without an Authorization header', async () => {
    const r = rig({ token: '' })
    await expect(r.download(update, () => {})).resolves.toBe('file:///cache/ro-idle-0.2.0.apk')
    expect(r.calls[0]?.headers).not.toHaveProperty('Authorization')
  })
  it('downloads an authenticated asset and verifies its byte count', async () => {
    const r = rig()
    const progress: number[] = []
    expect(await r.download(update, (value) => progress.push(value))).toBe('file:///cache/ro-idle-0.2.0.apk')
    expect(r.calls[0]?.url).toBe('https://api.github.com/repos/owner/private/releases/assets/42')
    expect(r.calls[0]?.headers.Authorization).toBe('Bearer test-token')
    expect(progress).toContain(1)
  })

  it('retries storage-host HTTP 400 through a signed redirect without the bearer header', async () => {
    const r = rig({ status: 400 })
    await r.download(update, () => {})
    expect(r.calls).toHaveLength(2)
    expect(r.calls[1]).toEqual({ url: 'https://release-assets.githubusercontent.com/signed-download', headers: {} })
  })

  it('deletes and rejects a truncated download', async () => {
    const r = rig({ size: 99 })
    await expect(r.download(update, () => {})).rejects.toThrow('size')
    expect(r.removed).toContain('file:///cache/ro-idle-0.2.0.apk')
  })

  it('cleans up a download interrupted by a network failure', async () => {
    const r = rig({ fail: true })
    await expect(r.download(update, () => {})).rejects.toThrow()
    expect(r.removed).toContain('file:///cache/ro-idle-0.2.0.apk')
  })

  it('does not retry token rejection or accept a non-HTTPS redirect', async () => {
    const rejected = rig({ status: 401 })
    await expect(rejected.download(update, () => {})).rejects.toThrow('401')
    expect(rejected.calls).toHaveLength(1)
    const download = createApkDownloader({
      config: { owner: 'o', repo: 'r', token: 't' }, cacheUri: 'file:///cache/',
      download: async (_url, uri) => ({ status: 400, uri }), redirect: async () => 'http://unsafe/apk',
      size: async () => 100, remove: async () => {}
    })
    await expect(download(update, () => {})).rejects.toThrow('redirect')
  })
})

describe('install flow', () => {
  it('saves the game after download and before opening the installer', async () => {
    const order: string[] = []
    await installUpdate(update, {
      download: async () => { order.push('download'); return 'file:///cache/update.apk' },
      save: async () => { order.push('save'); return true },
      install: async () => { order.push('install') }
    }, () => {})
    expect(order).toEqual(['download', 'save', 'install'])
  })

  it('does not open the installer when the save fails', async () => {
    let opened = false
    await expect(installUpdate(update, { download: async () => 'file:///cache/update.apk', save: async () => false, install: async () => { opened = true } }, () => {})).rejects.toThrow('saved')
    expect(opened).toBe(false)
  })
})
