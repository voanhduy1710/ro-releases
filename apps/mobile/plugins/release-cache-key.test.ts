import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
const { releaseCacheVersion } = createRequire(import.meta.url)('./release-cache-key.js')

describe('public Expo configuration in Metro cache keys', () => {
  const config = { version: '0.2.1', extra: { updateRepo: 'release-feed', buildDate: '2026-12-02' } }
  it('invalidates old embedded versions, extras and public environment', () => {
    const before = releaseCacheVersion('base', config, {})
    expect(releaseCacheVersion('base', { ...config, version: '0.2.2' }, {})).not.toBe(before)
    expect(releaseCacheVersion('base', { ...config, extra: { ...config.extra, updateRepo: 'changed' } }, {})).not.toBe(before)
    expect(releaseCacheVersion('base', config, { EXPO_PUBLIC_VALUE: 'changed' })).not.toBe(before)
    expect(releaseCacheVersion('base', config, { APP_MANIFEST: '{"version":"other"}' })).not.toBe(before)
  })
  it('is stable across key ordering, checkout paths and private signing environment', () => {
    const first = releaseCacheVersion('base', { ...config, _internal: { projectRoot: 'C:/one' } }, { ROIDLE_ANDROID_KEYSTORE_PASSWORD: 'test-only-one' })
    const second = releaseCacheVersion('base', { extra: { buildDate: '2026-12-02', updateRepo: 'release-feed' }, version: '0.2.1', _internal: { projectRoot: 'C:/two' } }, { ROIDLE_ANDROID_KEYSTORE_PASSWORD: 'test-only-two' })
    expect(second).toBe(first)
  })
})
