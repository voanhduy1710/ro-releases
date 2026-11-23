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

    // A sandboxed preload can only require Electron built-ins: no ES imports, no local or Node files.
    expect(preload).not.toMatch(/^\s*import[\s{*]/m)
    expect(preload).not.toMatch(/\bimport\(/)
    expect(preload).not.toMatch(/require\("node:/)
    const required = [...preload.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1])
    expect(required).toEqual(['electron'])
    expect(preload).toContain('exposeInMainWorld("roidle"')
  })
})
