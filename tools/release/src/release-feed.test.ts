import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { releaseFeed } from '../shared.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const require = createRequire(import.meta.url)

/** Owner decision 2026-11-30: all feeds and publication use the public ro-releases repository. */
describe('release feed: one public repository everywhere', () => {
  it('uses the owner-approved public repository', () => {
    expect(releaseFeed).toEqual({ owner: 'voanhduy1710', repo: 'ro-releases' })
  })

  it('the APK (app.config.js), the exe updater (main.ts) and electron-builder publish name it', () => {
    const { configureApp } = require('../../../apps/mobile/app.config.js') as {
      configureApp: (config: object, deps: { env: Record<string, string> }) => { extra: { updateOwner: string; updateRepo: string } }
    }
    const app = configureApp({ extra: {} }, { env: {} })
    expect({ owner: app.extra.updateOwner, repo: app.extra.updateRepo }).toEqual(releaseFeed)

    const builder = require('../../../apps/desktop/electron-builder.config.cjs') as { publish: { owner: string; repo: string; private: boolean } }
    expect(builder.publish.private).toBe(false)
    expect({ owner: builder.publish.owner, repo: builder.publish.repo }).toEqual(releaseFeed)

    const main = readFileSync(new URL('../../../apps/desktop/src/main.ts', import.meta.url), 'utf8')
    expect(main).toContain(`feed: { owner: '${releaseFeed.owner}', repo: '${releaseFeed.repo}' }`)
  })

  // The releases are public: anyone can unpack the APK or the exe, so no build may carry a token.
  it('the APK config never carries a token, whatever the file or the caller holds', () => {
    const { configureApp } = require('../../../apps/mobile/app.config.js') as {
      configureApp: (config: object, deps: { readToken: () => string; env: Record<string, string> }) => object
    }
    const app = configureApp({ extra: {} }, { readToken: () => 'github_pat_leak', env: { ROIDLE_REQUIRE_RELEASE: 'true' } })
    expect(JSON.stringify(app)).not.toContain('github_pat_leak')
    expect(app).not.toHaveProperty('extra.updateToken')
  })

  it.each(['apps/mobile/app.config.js', 'apps/desktop/scripts/build.mjs', 'apps/desktop/src/main.ts'])('%s reads and embeds no update token', (file) => {
    const text = readFileSync(path.join(root, file), 'utf8')
    expect(text).not.toMatch(/update-token|updateToken|UPDATE_TOKEN/)
  })

  it('release-android publishes there', () => {
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('../release-android.mjs', import.meta.url)), '0.2.0', '--publish', '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(output).toContain(`--repo ${releaseFeed.owner}/${releaseFeed.repo}`)
  })
})
