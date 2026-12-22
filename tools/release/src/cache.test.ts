// @ts-nocheck -- release helpers are plain JavaScript.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildInCache } from '../cached-build.mjs'
import { gameArtMirrorOptions, syncTree, writeChanged } from '../cache-files.mjs'
import { timed } from '../timing.mjs'
import { buildEnv } from '../build-android.mjs'
import { nativeCacheKey, nativePrebuildFlags } from '../native-cache.mjs'
import { signingEnv } from '../shared.mjs'
import { removeTree } from '../remove-tree.mjs'
import { verifyApkMetadata } from '../apk-metadata.mjs'

const slash = (file) => file.replaceAll('\\', '/')
function fixture({ existing = false, dirty = false, fail = '', cleanupFail = false } = {}) {
  const calls = []
  const content = new Map()
  const folder = path.resolve(os.tmpdir(), 'ro-cache-fake')
  const root = path.resolve(os.tmpdir(), 'ro-source-fake')
  const key = (rel) => slash(path.join(folder, rel))
  const source = (rel) => slash(path.join(root, rel))
  for (const name of ['assets-out', 'packages/game-data/data']) content.set(source(name), 'input')
  content.set(source('assets-out/manifest.json'), '{}')
  if (existing) { content.set(slash(folder), 'dir'); content.set(key('.release-cache/owner.json'), '{"common":"COMMON"}') }
  const deps = {
    exists: (file) => content.has(slash(file)),
    readText: (file) => content.get(slash(file)),
    writeText: (file, text) => content.set(slash(file), text),
    lock: () => { calls.push('lock'); return () => calls.push('unlock') },
    log: (line) => calls.push(line),
    mkdirp: () => {},
    syncTree: () => calls.push('sync'),
    copySigning: () => { calls.push('signing'); content.set(key('secrets'), 'secret') },
    copy: () => calls.push('copy-output'),
    remove: (file) => { calls.push(`remove:${slash(file)}`); if (cleanupFail && content.has(key('secrets'))) throw Error('cleanup failure'); content.delete(slash(file)) },
    run: (cmd, args, options) => {
      const call = [cmd, ...args].join(' ')
      calls.push(call)
      if (args.includes('--git-common-dir')) return 'COMMON'
      if (args.includes('--porcelain')) return dirty ? ' M changed-file' : ''
      if (args.includes('HEAD')) return 'SHA'
      if (call.includes('build-android')) {
        if (fail === 'apk') throw Error('apk failure')
        content.set(key('apps/mobile/android/app/build/outputs/apk/release/app-release.apk'), 'apk')
      }
      if (call.includes('build-desktop')) {
        expect(content.has(key('secrets'))).toBe(false)
        if (fail === 'exe') throw Error('exe failure')
        for (const name of ['RO-Idle-Setup-1.0.0.exe', 'RO-Idle-Setup-1.0.0.exe.blockmap', 'latest.yml']) content.set(key(`apps/desktop/release/${name}`), 'built')
      }
      if (fail === 'install' && cmd === 'pnpm') throw Error('install failure')
      return ''
    }
  }
  return { deps, calls, content, key, run: () => buildInCache({ buildDir: folder, root, outDir: path.join(root, 'out'), version: '1.0.0', node: 'node', files: { 'apps/mobile/app.json': '{}' }, deps }) }
}

describe('persistent release cache', () => {
  it('checks out the exact SHA, retains the worktree and removes signing inputs before the exe', () => {
    const f = fixture({ existing: true })
    f.run()
    expect(f.calls).toContain('git checkout --detach SHA')
    expect(f.calls.some(c => c.includes('worktree remove') || c.includes('--stop'))).toBe(false)
    expect(f.calls.at(-1)).toBe('unlock')
    expect(f.calls).toContain('git restore -- apps/mobile/app.json')
    expect(f.calls.filter(c => c === 'copy-output')).toHaveLength(4)
  })
  it.each(['apk', 'exe', 'install'])('removes secrets and releases the lock after %s failure', (fail) => {
    const f = fixture({ existing: true, fail })
    expect(f.run).toThrow(`${fail} failure`)
    expect(f.content.has(f.key('secrets'))).toBe(false)
    expect(f.calls.at(-1)).toBe('unlock')
    expect(f.calls.some(c => c.includes('git restore'))).toBe(true)
  })
  it('refuses dirty owned caches without overwriting tracked changes', () => {
    const f = fixture({ existing: true, dirty: true })
    f.content.set(f.key('secrets'), 'leftover')
    expect(f.run).toThrow('local changes')
    expect(f.content.has(f.key('secrets'))).toBe(false)
    expect(f.calls.some(c => c.includes('checkout') || c.includes('restore') || c === 'sync')).toBe(false)
    expect(f.calls.at(-1)).toBe('unlock')
  })
  it('refuses an unmanaged existing directory without deleting anything in it', () => {
    const f = fixture({ existing: true })
    f.content.delete(f.key('.release-cache/owner.json'))
    expect(f.run).toThrow('not an owned release cache')
    expect(f.calls.some(c => c.startsWith('remove:'))).toBe(false)
  })
  it('fails the build when signing cleanup fails and still unlocks', () => {
    const f = fixture({ existing: true, cleanupFail: true })
    expect(f.run).toThrow('cleanup failure')
    expect(f.calls.at(-1)).toBe('unlock')
    expect(f.calls.some(c => c.includes('build-desktop'))).toBe(false)
  })
  it('sets CI so Expo preserves Metro caches even when Gradle passes --reset-cache', () => {
    expect(buildEnv([], { CI: '0' }).CI).toBe('1')
  })
})

describe('generated input mirror', () => {
  it('excludes only unshipped custom palettes and unrelated asset-output files, pruning previous copies', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-art-inputs-'))
    try {
      const from = path.join(dir, 'from'), to = path.join(dir, 'to')
      for (const base of [from, to]) {
        mkdirSync(path.join(base, 'palettes/hair'), { recursive: true })
        for (const name of ['standard.pal', 'custom.pal']) writeFileSync(path.join(base, 'palettes/hair', name), name)
        writeFileSync(path.join(base, 'profile.log'), 'unrelated')
      }
      writeFileSync(path.join(from, 'manifest.json'), '{}')
      const options = gameArtMirrorOptions({ palettes: { heads: { head: {
        1: { file: 'palettes/hair/standard.pal', archive: 'data.grf' },
        2: { file: 'palettes/hair/custom.pal', archive: 'custom.grf' }
      } } } })
      syncTree(from, to, options)
      expect(readFileSync(path.join(to, 'palettes/hair/standard.pal'), 'utf8')).toBe('standard.pal')
      expect(() => statSync(path.join(to, 'palettes/hair/custom.pal'))).toThrow()
      expect(() => statSync(path.join(to, 'profile.log'))).toThrow()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('mirrors every folder the asset copier reads, including optional music', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-art-folders-'))
    try {
      const from = path.join(dir, 'from'), to = path.join(dir, 'to')
      const folders = ['monsters', 'items', 'players', 'ui', 'backgrounds', 'tables', 'music', 'minimaps', 'sounds']
      for (const folder of folders) { mkdirSync(path.join(from, folder), { recursive: true }); writeFileSync(path.join(from, folder, 'f'), folder) }
      writeFileSync(path.join(from, 'manifest.json'), '{}')
      syncTree(from, to, gameArtMirrorOptions({}))
      for (const folder of folders) expect(readFileSync(path.join(to, folder, 'f'), 'utf8')).toBe(folder)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('preserves timestamps for equal bytes, updates equal-size edits and removes vanished files', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-inputs-'))
    try {
      const from = path.join(dir, 'from'), to = path.join(dir, 'to')
      mkdirSync(from); mkdirSync(to)
      writeFileSync(path.join(from, 'a'), 'one')
      syncTree(from, to)
      const file = path.join(to, 'a')
      utimesSync(file, 1, 1)
      syncTree(from, to)
      expect(statSync(file).mtimeMs).toBe(1000)
      writeFileSync(path.join(to, 'stale'), 'remove')
      writeFileSync(path.join(from, 'a'), 'two')
      syncTree(from, to)
      expect(readFileSync(file, 'utf8')).toBe('two')
      expect(() => statSync(path.join(to, 'stale'))).toThrow()
      utimesSync(file, 1, 1)
      expect(writeChanged(file, 'two')).toBe(false)
      expect(statSync(file).mtimeMs).toBe(1000)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

it('prints timing starts and failure durations', () => {
  const lines = []
  let clock = 0
  expect(() => timed('test', () => { throw Error('failed') }, line => lines.push(line), () => clock += 1000)).toThrow('failed')
  expect(lines[0]).toContain('start=1970-01-01T00:00:01.000Z')
  expect(lines[1]).toContain('duration=1.000s status=failed')
})

it('explicitly disables Expo default cleaning when native inputs match', () => {
  expect(nativePrebuildFlags(true)).toEqual(['--clean'])
  expect(nativePrebuildFlags(false)).toEqual(['--no-clean'])
})

it('keeps native outputs for version bumps but invalidates changed icons, plugins and dependencies', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-native-key-'))
  try {
    for (const rel of ['apps/mobile/plugins', 'apps/mobile/assets']) mkdirSync(path.join(dir, rel), { recursive: true })
    const config = path.join(dir, 'apps/mobile/app.json')
    writeFileSync(config, JSON.stringify({ expo: { version: '1.0.0', android: { versionCode: 1 } } }))
    writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'dependencies:\n  example: 1\n')
    writeFileSync(path.join(dir, 'apps/mobile/app.config.js'), 'config')
    writeFileSync(path.join(dir, 'apps/mobile/assets/icon.png'), 'icon')
    writeFileSync(path.join(dir, 'apps/mobile/plugins/signing.js'), 'plugin')
    const before = nativeCacheKey(dir)
    writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'dependencies:\r\n  example: 1\r\n')
    expect(nativeCacheKey(dir)).toBe(before)
    writeFileSync(config, JSON.stringify({ expo: { version: '2.0.0', android: { versionCode: 2 } } }))
    expect(nativeCacheKey(dir)).toBe(before)
    writeFileSync(path.join(dir, 'apps/mobile/assets/icon.png'), 'changed')
    const icon = nativeCacheKey(dir)
    expect(icon).not.toBe(before)
    rmSync(path.join(dir, 'apps/mobile/plugins/signing.js'))
    const plugin = nativeCacheKey(dir)
    expect(plugin).not.toBe(icon)
    writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'new dependency')
    expect(nativeCacheKey(dir)).not.toBe(plugin)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

it('resolves a stale absolute keystore setting to this checkout secrets folder', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-signing-env-'))
  try {
    mkdirSync(path.join(dir, 'secrets'))
    writeFileSync(path.join(dir, 'secrets/android-signing.env'), [
      'ROIDLE_ANDROID_KEYSTORE_PATH="C:/deleted/workspace/secrets/release.keystore"',
      'ROIDLE_ANDROID_KEYSTORE_PASSWORD=test-placeholder',
      'ROIDLE_ANDROID_KEY_ALIAS=test-placeholder',
      'ROIDLE_ANDROID_KEY_PASSWORD=test-placeholder'
    ].join('\n'))
    expect(signingEnv(dir).ROIDLE_ANDROID_KEYSTORE_PATH).toBe(path.join(dir, 'secrets/release.keystore'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

it('removes generated trees longer than the Windows path limit', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-long-cleanup-'))
  const nested = path.join(dir, ...Array.from({ length: 9 }, (_, i) => `dependency-${i}-${'x'.repeat(30)}`))
  mkdirSync(path.toNamespacedPath(nested), { recursive: true })
  writeFileSync(path.toNamespacedPath(path.join(nested, 'file')), 'generated')
  removeTree(dir)
  expect(() => statSync(dir)).toThrow()
})

it('rejects stale cached APK versions and a missing launcher icon', () => {
  const expected = { packageName: 'com.example.game', version: '1.2.3', versionCode: 4 }
  const good = "package: name='com.example.game' versionCode='4' versionName='1.2.3'\napplication-icon-160: 'res/mipmap/icon.png'\n"
  expect(() => verifyApkMetadata(expected, good)).not.toThrow()
  expect(() => verifyApkMetadata(expected, good.replace("versionName='1.2.3'", "versionName='1.2.2'"))).toThrow('version')
  expect(() => verifyApkMetadata(expected, good.replace("versionCode='4'", "versionCode='3'"))).toThrow('version')
  expect(() => verifyApkMetadata(expected, good.split('\n')[0])).toThrow('icon')
})
