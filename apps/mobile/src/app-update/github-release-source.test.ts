import { describe, expect, it } from 'vitest'
import { createGithubReleaseSource } from './github-release-source.ts'

const config = { owner: 'owner', repo: 'private-repo', token: 'test-token' }
const release = (tag: string, apk = true, draft = false) => ({
  tag_name: tag, draft, prerelease: false, body: 'Changes',
  assets: apk ? [{ id: 42, name: 'ro-idle.apk', size: 100, state: 'uploaded' }] : []
})
const signal = () => new AbortController().signal

describe('GitHub release source', () => {
  it('authenticates only to the API and skips a newer release without an APK', async () => {
    const calls: { url: string; headers: Headers }[] = []
    const source = createGithubReleaseSource(async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers) })
      return new Response(JSON.stringify([release('v0.3.0', false), release('v0.2.0')]))
    }, config)
    expect(await source.check('0.1.0', signal())).toEqual({ kind: 'available', version: '0.2.0', assetId: 42, sizeBytes: 100, notes: 'Changes' })
    expect(calls[0]?.url).toBe('https://api.github.com/repos/owner/private-repo/releases?per_page=10')
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer test-token')
  })

  it('ignores drafts, prereleases, malformed assets and older releases', async () => {
    const records = [release('v9.0.0', true, true), { ...release('v8.0.0'), prerelease: true }, release('v0.1.0'),
      { ...release('v7.0.0'), assets: [{ id: -1, size: 10, name: 'bad.apk' }] }]
    const source = createGithubReleaseSource(async () => new Response(JSON.stringify(records)), config)
    expect(await source.check('0.1.0', signal())).toEqual({ kind: 'current' })
  })

  it('selects the highest numeric version even when records arrive out of order', async () => {
    const source = createGithubReleaseSource(async () => new Response(JSON.stringify([release('v0.9.0'), release('v0.10.0')])), config)
    expect(await source.check('0.1.0', signal())).toMatchObject({ version: '0.10.0' })
  })

  it('reports token rejection without including the token or response body', async () => {
    const source = createGithubReleaseSource(async () => new Response('secret response', { status: 401 }), config)
    await expect(source.check('0.1.0', signal())).rejects.toThrow('token rejected')
  })

  it('does not make a request without configuration', async () => {
    let requested = false
    const source = createGithubReleaseSource(async () => { requested = true; throw new Error('unreachable') }, { ...config, token: '' })
    await expect(source.check('0.1.0', signal())).rejects.toThrow('not configured')
    expect(requested).toBe(false)
  })
})
