import { describe, expect, it } from 'vitest'
import { createGithubReleaseSource } from './github-release-source.ts'

const config = { owner: 'owner', repo: 'private-repo', token: 'test-token' }
const release = (tag: string, apk = true, draft = false) => ({
  tag_name: tag, draft, prerelease: false, body: 'Changes',
  assets: apk ? [{ id: 42, name: 'ro-idle.apk', size: 100, state: 'uploaded' }] : []
})
const signal = () => new AbortController().signal

describe('GitHub release source', () => {
  it('checks public releases without an Authorization header', async () => {
    const source = createGithubReleaseSource(async (_input, init) => {
      expect(new Headers(init?.headers).has('Authorization')).toBe(false)
      return new Response(JSON.stringify([release('v0.2.0')]))
    }, { ...config, token: '' })
    expect(await source.check('0.1.0', signal())).toMatchObject({ kind: 'available', version: '0.2.0' })
  })
  it.each([403,429])('reports tokenless rate limits (HTTP %s)', async status => {
    const source = createGithubReleaseSource(async () => new Response(null, { status, headers: { 'x-ratelimit-remaining': '0' } }), { ...config, token: '' })
    await expect(source.check('0.1.0', signal())).rejects.toThrow('60 requests per hour')
  })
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

  it.each([401, 403])('reports token rejection without including the token or response body (HTTP %s)', async (status) => {
    const source = createGithubReleaseSource(async () => new Response('secret response', { status }), config)
    await expect(source.check('0.1.0', signal())).rejects.toThrow('token rejected')
  })

  it.each([403, 429])('reports rate limiting clearly (HTTP %s)', async status => {
    const source = createGithubReleaseSource(async () => new Response('secret response', { status, headers: { 'x-ratelimit-remaining': '0' } }), config)
    await expect(source.check('0.1.0', signal())).rejects.toThrow('rate limit reached')
    await expect(source.check('0.1.0', signal())).rejects.toThrow('60 requests per hour')
  })

  it('recognizes 429 without rate-limit headers', async () => {
    const source = createGithubReleaseSource(async () => new Response(null, { status: 429 }), config)
    await expect(source.check('0.1.0', signal())).rejects.toThrow('rate limit reached')
  })

  it('does not make a request without configuration', async () => {
    let requested = false
    const source = createGithubReleaseSource(async () => { requested = true; throw new Error('unreachable') }, { ...config, repo: '' })
    await expect(source.check('0.1.0', signal())).rejects.toThrow('not configured')
    expect(requested).toBe(false)
  })
})
