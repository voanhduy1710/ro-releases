import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
const require = createRequire(import.meta.url)

describe('release configuration', () => {
  it('points native builds at the public feed, retaining other extras and adding no credential', () => {
    const { configureApp } = require('../app.config.js')
    const config = configureApp({ extra: { existing: 1 } }, { env: {} })
    expect(config.extra).toEqual({ existing: 1, buildDate: new Date().toISOString().slice(0, 10), updateOwner: 'voanhduy1710', updateRepo: 'ro-releases' })
  })
  it('allows a release build without any token', () => {
    const { configureApp } = require('../app.config.js')
    expect(() => configureApp({}, { env: { ROIDLE_REQUIRE_RELEASE: 'true' } })).not.toThrow()
  })
  it('takes the feed overrides from the environment', () => {
    const { configureApp } = require('../app.config.js')
    const config = configureApp({}, { env: { ROIDLE_UPDATE_OWNER: 'someone', ROIDLE_UPDATE_REPO: 'elsewhere' } })
    expect(config.extra).toMatchObject({ updateOwner: 'someone', updateRepo: 'elsewhere' })
  })
})
