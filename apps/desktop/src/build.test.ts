import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..')
const out = mkdtempSync(path.join(os.tmpdir(), 'ro-idle-desktop-build-'))
afterAll(() => rmSync(out, { recursive: true, force: true }))

describe('scripts/build.mjs', () => {
  it('bundles main (ESM) and a sandbox-safe preload (one CommonJS file)', () => {
    execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), `--outdir=${out}`], { cwd: root, stdio: 'pipe' })
    const main = readFileSync(path.join(out, 'main.js'), 'utf8')
    const preload = readFileSync(path.join(out, 'preload.js'), 'utf8')

    expect(main).toMatch(/from "electron"/)
    expect(main).not.toMatch(/from "\.\.?\//) // local modules are inlined
    // electron-updater (CommonJS) is bundled in: its require calls need a real require in the ES module.
    expect(main).toContain('__roIdleCreateRequire(import.meta.url)')
    // The update token placeholder is always replaced at build time (by '' when secrets/update-token.txt is missing).
    expect(main).not.toContain('__RO_IDLE_UPDATE_TOKEN__')
    // Devtools are off unless the build ran with RO_IDLE_ALLOW_DEVTOOLS=1 (the placeholder becomes the literal false).
    expect(main).not.toContain('__RO_IDLE_ALLOW_DEVTOOLS__')
    expect(main).toMatch(/BUILT_WITH_DEVTOOLS = true \? false : false/)

    // A sandboxed preload can only require Electron built-ins: no ES imports, no local or Node files.
    expect(preload).not.toMatch(/^\s*import[\s{*]/m)
    expect(preload).not.toMatch(/\bimport\(/)
    expect(preload).not.toMatch(/require\("node:/)
    const required = [...preload.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1])
    expect(required).toEqual(['electron'])
    expect(preload).toContain('exposeInMainWorld("roidle"')
  })

  it('RO_IDLE_ALLOW_DEVTOOLS=1 makes a build that keeps devtools', () => {
    const dev = path.join(out, 'dev')
    execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), `--outdir=${dev}`], {
      cwd: root,
      stdio: 'pipe',
      env: { ...process.env, RO_IDLE_ALLOW_DEVTOOLS: '1' }
    })
    expect(readFileSync(path.join(dev, 'main.js'), 'utf8')).toMatch(/BUILT_WITH_DEVTOOLS = true \? true : false/)
  })
})
