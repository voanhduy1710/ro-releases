import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
const require = createRequire(import.meta.url)

describe('release configuration', () => {
  it('includes a trimmed updater token in native build extras, retaining other extras', () => {
    const { configureApp } = require('../app.config.js')
    const config = configureApp({ extra: { existing: 1 } }, { readToken: () => '  test-token\n', env: {} })
    expect(config.extra).toMatchObject({ existing: 1, updateToken: 'test-token', updateOwner: 'voanhduy1710', updateRepo: 'ro-idle-releases' })
  })
  it('allows an unconfigured development build but refuses a required release without a token', () => {
    const { configureApp } = require('../app.config.js')
    expect(configureApp({}, { readToken: () => '', env: {} }).extra.updateToken).toBe('')
    expect(() => configureApp({}, { readToken: () => '', env: { ROIDLE_REQUIRE_RELEASE: 'true' } })).toThrow('token')
  })
  it('lets a release build go without a token only when explicitly allowed', () => {
    const { configureApp } = require('../app.config.js')
    const config = configureApp({}, { readToken: () => '', env: { ROIDLE_REQUIRE_RELEASE: 'true', ROIDLE_ALLOW_NO_UPDATE_TOKEN: 'true' } })
    expect(config.extra.updateToken).toBe('')
  })
  it('keeps the token out of web config even when the no-token opt-out is set', () => {
    const { configureApp } = require('../app.config.js')
    expect(configureApp({}, { readToken: () => 'test-token', env: { ROIDLE_WEB_BUILD: 'true', ROIDLE_ALLOW_NO_UPDATE_TOKEN: 'true' } }).extra.updateToken).toBe('')
  })
  it('never puts the private updater token in web export config', () => {
    const { configureApp } = require('../app.config.js')
    expect(configureApp({}, { readToken: () => 'test-token', env: { ROIDLE_WEB_BUILD: 'true' } }).extra.updateToken).toBe('')
  })
})
