import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { defaultSmoke, parseCliOptions, resolveOptions } from './cli-options.ts'

const cwd = path.resolve('/work')

describe('resolveOptions', () => {
  const argv = ['--web-dist=C:\\evil', '--user-data-dir=ud', '--smoke', '--smoke-hold-ms=5']
  const env = { RO_IDLE_WEB_DIST: 'C:\\evil2' }

  it('packaged: every flag and env var is ignored', () => {
    expect(resolveOptions({ isPackaged: true, argv, env, cwd })).toEqual({ webDist: null, userDataDir: null, smoke: null })
  })

  it('packaged: malformed flags do not throw', () => {
    expect(() =>
      resolveOptions({ isPackaged: true, argv: ['--smoke', '--smoke-hold-ms=-1', '--smoke-wasm=../x'], env: {}, cwd })
    ).not.toThrow()
  })

  it('unpackaged: parsed as parseCliOptions does', () => {
    expect(resolveOptions({ isPackaged: false, argv, env, cwd })).toEqual(parseCliOptions(argv, env, cwd))
    expect(resolveOptions({ isPackaged: false, argv, env, cwd }).webDist).toBe(path.resolve(cwd, 'C:\\evil'))
    expect(() => resolveOptions({ isPackaged: false, argv: ['--smoke', '--smoke-hold-ms=-1'], env: {}, cwd })).toThrow(/smoke-hold-ms/)
  })

  it('main.ts goes through resolveOptions, never parseCliOptions, and loads smoke lazily', () => {
    const main = readFileSync(path.join(import.meta.dirname, 'main.ts'), 'utf8')
    expect(main).not.toMatch(/parseCliOptions/)
    expect(main).toMatch(/resolveOptions\(\{\s*isPackaged: app\.isPackaged/)
    expect(main).not.toMatch(/^import (?!type)[^\n]*['"]\.\/smoke\.ts['"]/m)
    expect(main).toMatch(/await import\('\.\/smoke\.ts'\)/)
  })
})

describe('parseCliOptions', () => {
  it('defaults to nothing set', () => {
    expect(parseCliOptions(['electron.exe', '.'], {}, cwd)).toEqual({ webDist: null, userDataDir: null, smoke: null })
  })

  it('reads the dist folder from the flag, then the env var, resolved against cwd', () => {
    expect(parseCliOptions(['--web-dist=dev/hello'], {}, cwd).webDist).toBe(path.resolve(cwd, 'dev/hello'))
    expect(parseCliOptions([], { RO_IDLE_WEB_DIST: 'x' }, cwd).webDist).toBe(path.resolve(cwd, 'x'))
    expect(parseCliOptions(['--web-dist=a'], { RO_IDLE_WEB_DIST: 'b' }, cwd).webDist).toBe(path.resolve(cwd, 'a'))
  })

  it('reads the user-data dir', () => {
    expect(parseCliOptions(['--user-data-dir=ud'], {}, cwd).userDataDir).toBe(path.resolve(cwd, 'ud'))
  })

  it('turns smoke on with defaults, and reads its options', () => {
    expect(parseCliOptions(['--smoke'], {}, cwd).smoke).toEqual(defaultSmoke)
    expect(
      parseCliOptions(
        ['--smoke', '--smoke-wait=#ok', '--smoke-wasm=tiny.wasm', '--smoke-hold-ms=5000', '--smoke-timeout-ms=1000'],
        {},
        cwd
      ).smoke
    ).toEqual({ waitFor: '#ok', wasm: 'tiny.wasm', holdMs: 5000, timeoutMs: 1000 })
  })

  it('refuses bad numbers and wasm paths that leave the app root', () => {
    expect(() => parseCliOptions(['--smoke', '--smoke-hold-ms=-1'], {}, cwd)).toThrow(/smoke-hold-ms/)
    expect(() => parseCliOptions(['--smoke', '--smoke-timeout-ms=abc'], {}, cwd)).toThrow(/smoke-timeout-ms/)
    expect(() => parseCliOptions(['--smoke', '--smoke-wasm=../x.wasm'], {}, cwd)).toThrow(/smoke-wasm/)
    expect(() => parseCliOptions(['--smoke', '--smoke-wasm=/x.wasm'], {}, cwd)).toThrow(/smoke-wasm/)
  })
})
