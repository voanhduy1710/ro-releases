import { afterEach, describe, expect, it, vi } from 'vitest'
const fake = vi.hoisted(() => ({ requests: [] as { url: string; headers: Record<string, string> }[], redirects: vi.fn(), removed: [] as string[] }))
vi.mock('expo/fetch', () => ({ fetch: fake.redirects }))
vi.mock('expo-intent-launcher', () => ({ startActivityAsync: vi.fn() }))
vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/', getInfoAsync: async () => ({ exists: true, isDirectory: false, size: 100 }),
  deleteAsync: async (uri: string) => { fake.removed.push(uri) }, getContentUriAsync: async () => 'content://apk',
  createDownloadResumable: (url: string, uri: string, options: { headers: Record<string, string> }) => ({ downloadAsync: async () => {
    fake.requests.push({ url, headers: options.headers })
    return { status: fake.requests.length === 1 ? 400 : 200, uri }
  } })
}))
import { downloadApk } from './apk-download.android.ts'
afterEach(() => { vi.unstubAllGlobals(); fake.requests.length = 0; fake.removed.length = 0; fake.redirects.mockReset() })
describe('Android redirect adapter', () => {
  it('uses the Expo native HTTP redirect control rather than React Native global fetch, then drops auth', async () => {
    const globalFetch = vi.fn(async () => { throw new Error('React Native fetch cannot expose redirects') })
    vi.stubGlobal('fetch', globalFetch)
    fake.redirects.mockResolvedValue(new Response(null, { status: 302, headers: { Location: 'https://release-assets.githubusercontent.com/signed' } }))
    const result = await downloadApk({ kind: 'available', version: '0.2.0', assetId: 42, sizeBytes: 100, notes: '' }, { owner: 'o', repo: 'r', token: 'test-token' }, () => {})
    expect(result).toBe('file:///cache/ro-idle-0.2.0.apk')
    expect(globalFetch).not.toHaveBeenCalled()
    expect(fake.redirects).toHaveBeenCalledWith('https://api.github.com/repos/o/r/releases/assets/42', expect.objectContaining({ redirect: 'manual' }))
    expect(fake.requests[1]).toEqual({ url: 'https://release-assets.githubusercontent.com/signed', headers: {} })
  })
})
