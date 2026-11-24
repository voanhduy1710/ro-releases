import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { releaseFeed } from '../shared.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const require = createRequire(import.meta.url)

/**
 * Review M1: the update token baked into the APK and the exe can be read out of them, so it may only read a
 * repository that holds releases and nothing else. Every place that names the feed must name that one.
 */
describe('release feed: one releases-only repository everywhere', () => {
  it('is not the source repository', () => {
    expect(releaseFeed).toEqual({ owner: 'voanhduy1710', repo: 'ro-idle-releases' })
    expect(releaseFeed.repo).not.toBe('ro-mobile-game')
  })

  it('the APK (app.config.js), the exe updater (main.ts) and electron-builder publish name it', () => {
    const { configureApp } = require('../../../apps/mobile/app.config.js') as {
      configureApp: (config: object, deps: { readToken: () => string; env: Record<string, string> }) => { extra: { updateOwner: string; updateRepo: string } }
    }
    const app = configureApp({ extra: {} }, { readToken: () => '', env: {} })
    expect({ owner: app.extra.updateOwner, repo: app.extra.updateRepo }).toEqual(releaseFeed)

    const builder = require('../../../apps/desktop/electron-builder.config.cjs') as { publish: { owner: string; repo: string } }
    expect({ owner: builder.publish.owner, repo: builder.publish.repo }).toEqual(releaseFeed)

    const main = readFileSync(new URL('../../../apps/desktop/src/main.ts', import.meta.url), 'utf8')
    expect(main).toContain(`feed: { owner: '${releaseFeed.owner}', repo: '${releaseFeed.repo}' }`)
  })

  it('release-android publishes there', () => {
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('../release-android.mjs', import.meta.url)), '0.2.0', '--publish', '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(output).toContain(`--repo ${releaseFeed.owner}/${releaseFeed.repo}`)
  })
})
