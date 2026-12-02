import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const script = (name: string) => fileURLToPath(new URL(`../${name}.mjs`, import.meta.url))

describe('release tools without an SDK or credentials', () => {
  it('previews release steps without modifying the version or publishing', () => {
    const config = new URL('../../../apps/mobile/app.json', import.meta.url)
    const before = readFileSync(config, 'utf8')
    const output = execFileSync(process.execPath, [script('release-android'), '0.2.0', '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(output).toContain('typecheck')
    expect(output).toContain('build-android')
    expect(output).toContain('0.2.0')
    expect(output).toContain('publish: false')
    expect(readFileSync(config, 'utf8')).toBe(before)
  })

  it('rejects malformed versions before doing anything', () => {
    const result = spawnSync(process.execPath, [script('release-android'), '0.2.0-beta', '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('plain x.y.z')
  })

  it('previews build and key creation without starting native tools or exposing passwords', () => {
    const build = execFileSync(process.execPath, [script('build-android'), '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(build).toContain('assembleRelease')
    expect(build).toContain('--clean')
    expect(build).toContain('arm64-v8a')
    // A retained build folder must never reuse an old JS bundle: Gradle does not track game-core, art or music.
    expect(build).toContain(':app:createBundleReleaseJsAndAssets --rerun assembleRelease')
    expect(build).toContain('apksigner verify --print-certs')
    const key = execFileSync(process.execPath, [script('make-keystore'), '--dry-run'], { cwd: root, encoding: 'utf8' })
    expect(key).toContain('android-signing.env')
    expect(key).toContain('android-signing.sha256')
    expect(key).not.toContain('storepass ')
  })
})
