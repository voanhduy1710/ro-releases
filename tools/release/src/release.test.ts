// @ts-nocheck -- plain .mjs modules; tools/release has no tsconfig
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseCLI } from 'vitest/node'
import { isMainModule } from '../shared.mjs'
import { buildEnv } from '../build-android.mjs'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { productionDeps } from '../release.mjs'
import { artifactNames, buildApkInWorktree, changelogProblem, cleanupWorktree, checkArtifacts, checkLatestYml, executeRelease, FULL_TEST_ARGS, ghCommand, nextVersions, parseArgs, patchVersionText, planSteps } from '../release-lib.mjs'

const feed = { owner: 'o', repo: 'r' }

describe('release input copy', () => {
  it('copies junction contents into an independent directory without creating symlinks', () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), 'ro-release-copy-'))
    try {
      const source = path.join(temp, 'source')
      const link = path.join(temp, 'assets-out')
      const target = path.join(temp, 'build/assets-out')
      mkdirSync(source)
      writeFileSync(path.join(source, 'manifest.json'), '{"art":true}')
      symlinkSync(source, link, process.platform === 'win32' ? 'junction' : 'dir')
      productionDeps().copy(link, target)
      expect(lstatSync(target).isSymbolicLink()).toBe(false)
      rmSync(source, { recursive: true })
      expect(readFileSync(path.join(target, 'manifest.json'), 'utf8')).toBe('{"art":true}')
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  })
})
const root = '/repo'
const node = 'node'
const mobile = { expo: { version: '0.1.0', android: { versionCode: 4 } } }
const desktop = { name: 'd', version: '0.1.0' }
const mobilePkg = { name: 'm', version: '0.1.0' }

describe('parseArgs', () => {
  it('accepts a plain version with options', () => {
    expect(parseArgs(['1.2.3', '--dry-run', '--build-dir', 'D:\\x'])).toMatchObject({ version: '1.2.3', dryRun: true, publish: false, buildDir: 'D:\\x' })
  })
  it('rejects bad versions, unknown flags and --publish without notes', () => {
    expect(() => parseArgs(['1.2'])).toThrow('plain x.y.z')
    expect(() => parseArgs(['1.2.3-beta'])).toThrow('plain x.y.z')
    expect(() => parseArgs([])).toThrow('plain x.y.z')
    expect(() => parseArgs(['1.2.3', '--nope'])).toThrow('Unknown release option')
    expect(() => parseArgs(['1.2.3', '--publish'])).toThrow('--notes-file')
    expect(parseArgs(['1.2.3', '--publish', '--notes-file', 'n.md']).publish).toBe(true)
  })
})

describe('nextVersions', () => {
  it('bumps both files and versionCode by one', () => {
    const next = nextVersions({ mobileConfig: mobile, mobilePackage: mobilePkg, desktopPackage: desktop, target: '0.2.0' })
    expect(next.mobile.expo.version).toBe('0.2.0')
    expect(next.mobile.expo.android.versionCode).toBe(5)
    expect(next.desktop.version).toBe('0.2.0')
    expect(mobile.expo.android.versionCode).toBe(4)
  })
  it('refuses an older version than either file', () => {
    expect(() => nextVersions({ mobileConfig: mobile, mobilePackage: mobilePkg, desktopPackage: { ...desktop, version: '0.3.0' }, target: '0.2.0' })).toThrow('older')
  })
  it('syncs a lagging file without raising versionCode again', () => {
    const next = nextVersions({ mobileConfig: { expo: { version: '0.2.0', android: { versionCode: 5 } } }, mobilePackage: mobilePkg, desktopPackage: desktop, target: '0.2.0' })
    expect(next.mobile.expo.android.versionCode).toBe(5)
    expect(next.mobilePackage.version).toBe('0.2.0')
    expect(next.desktop.version).toBe('0.2.0')
  })
})

const notesFile = '/repo/apps/mobile/src/screens/more/release-notes.ts'
const changelog = (version: string, date: string) => `/** Source */
export const RELEASE_NOTES = [
  { version: '${version}', date: '${date}', notes: [
    'One.'
  ] },
  { version: '0.1.0', date: '2026-11-01', notes: ['First.'] }
] as const
`

function fakeDeps(overrides = {}) {
  const files = new Map<string, string>([
    ['/repo/apps/mobile/app.json', JSON.stringify(mobile)],
    ['/repo/apps/mobile/package.json', JSON.stringify(mobilePkg)],
    ['/repo/apps/desktop/package.json', JSON.stringify(desktop)],
    [notesFile, changelog('0.2.0', '2026-11-30')],
    ['/repo/secrets', 'dir']
  ])
  const calls: string[] = []
  const deps = {
    files, calls,
    run: (cmd, args) => { calls.push([cmd, ...args].join(' ')); return '' },
    exists: (p) => files.has(p.replaceAll('\\', '/')),
    readText: (p) => files.get(p.replaceAll('\\', '/')) ?? '',
    writeText: (p, t) => { files.set(p.replaceAll('\\', '/'), t) },
    copy: (a, b) => { files.set(b.replaceAll('\\', '/'), files.get(a.replaceAll('\\', '/')) ?? 'x') },
    mkdirp: () => {},
    remove: (p) => { calls.push(`remove ${p}`) },
    sha512: () => 'SHA',
    verifyApk: () => {},
    log: (l) => { calls.push(`log ${l}`) },
    ...overrides
  }
  return deps
}
const paths = { mobile: '/repo/apps/mobile/app.json', mobilePackage: '/repo/apps/mobile/package.json', desktop: '/repo/apps/desktop/package.json', mobileRel: 'a', mobilePackageRel: 'c', desktopRel: 'b' }
const names = artifactNames('0.2.0')
const yml = (sha = 'SHA', version = '0.2.0') => `version: ${version}\nfiles:\n  - url: ${names.setup}\n    sha512: ${sha}\n    size: 1\npath: ${names.setup}\nsha512: ${sha}\n`

describe('three-file version bump', () => {
  it('bumps the first, brings a lagging mobile package.json up, and keeps formatting', () => {
    const next = nextVersions({ mobileConfig: { expo: { version: '0.2.0', android: { versionCode: 5 } } }, mobilePackage: { version: '0.1.0' }, desktopPackage: { version: '0.2.0' }, target: '0.2.0' })
    expect(next.mobilePackage.version).toBe('0.2.0')
    expect(next.mobile.expo.android.versionCode).toBe(5)
    expect(() => nextVersions({ mobileConfig: mobile, mobilePackage: { version: '0.5.0' }, desktopPackage: desktop, target: '0.2.0' })).toThrow('older')
    const text = '{\n  "expo": {\n    "version": "0.1.0",\n    "tags": ["a", "b"],\n    "android": { "versionCode": 4 }\n  }\n}\n'
    expect(patchVersionText(text, { version: '0.2.0', versionCode: 5 })).toBe(text.replace('0.1.0', '0.2.0').replace('4', '5'))
    expect(() => patchVersionText('{}', { version: '1.0.0' })).toThrow('version')
  })
  it('a real run writes all three files, commits all three paths and copies all three into the worktree', () => {
    const deps = fakeDeps()
    deps.files.set(paths.mobile, '{\n  "expo": { "version": "0.1.0", "android": { "versionCode": 4 } }\n}\n')
    deps.files.set(paths.mobilePackage, '{\n  "version": "0.1.0"\n}\n')
    deps.files.set(paths.desktop, '{\n  "version": "0.1.0"\n}\n')
    deps.run = (cmd, args) => { deps.calls.push([cmd, ...args].join(' ')); if (args.some((a) => String(a).endsWith('build-android.mjs'))) throw new Error('stop'); return '' }
    expect(() => executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })).toThrow('stop')
    // the worktree got all three bumped files, then a failure restored the originals
    expect(deps.files.get('/ro/apps/mobile/package.json')).toContain('0.2.0')
    expect(deps.files.get('/ro/apps/mobile/app.json')).toContain('"versionCode": 5')
    expect(deps.files.get(paths.mobilePackage)).toContain('0.1.0')
    expect(deps.files.get(paths.mobile)).toContain('0.1.0')
  })
  it('the real repo files carry one and the same version', () => {
    const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../${rel}`, import.meta.url)), 'utf8'))
    const versions = { 'app.json': read('apps/mobile/app.json').expo.version, 'mobile package.json': read('apps/mobile/package.json').version, 'desktop package.json': read('apps/desktop/package.json').version }
    expect(new Set(Object.values(versions)).size, JSON.stringify(versions)).toBe(1)
  })
})

describe('no update token', () => {
  const completing = (deps) => {
    deps.run = (cmd, args) => {
      deps.calls.push([cmd, ...args].join(' '))
      if (args.some((a) => String(a).endsWith('build-android.mjs'))) deps.files.set('/ro/apps/mobile/android/app/build/outputs/apk/release/app-release.apk', 'apk')
      if (args.some((a) => String(a).endsWith('build-desktop.mjs'))) {
        for (const n of [names.setup, names.blockmap]) deps.files.set(`/repo/apps/desktop/release/${n}`, 'x')
        deps.files.set('/repo/apps/desktop/release/latest.yml', yml())
      }
      return ''
    }
  }
  it('prepares a public release without reading any token file', () => {
    const deps = fakeDeps()
    completing(deps)
    const read: string[] = []
    const readText = deps.readText
    deps.readText = (p) => { read.push(p); return readText(p) }
    expect(() => executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })).not.toThrow()
    expect(deps.calls.some(c => c.endsWith('build-android.mjs'))).toBe(true)
    expect(read.filter(p => p.includes('token'))).toEqual([])
  })
  it('rebuilds an already committed version without attempting an empty version commit', () => {
    const deps = fakeDeps()
    completing(deps)
    for (const file of [paths.mobile, paths.mobilePackage, paths.desktop]) {
      deps.files.set(file, patchVersionText(deps.files.get(file), { version: '0.2.0', ...(file === paths.mobile ? { versionCode: 5 } : {}) }))
    }
    const run = deps.run
    deps.run = (cmd, args) => {
      if (cmd === 'git' && args[0] === 'commit') throw new Error('nothing to commit')
      return run(cmd, args)
    }
    expect(() => executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })).not.toThrow()
    expect(deps.calls.some((c) => c.endsWith('build-android.mjs'))).toBe(true)
    expect(JSON.parse(deps.files.get(paths.mobile)).expo.android.versionCode).toBe(5)
  })
  it('--no-update-token is still accepted and passed to build-android; without it none is passed', () => {
    const without = fakeDeps(); completing(without)
    executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro', '--no-update-token']), root, node, feed, paths, deps: without })
    expect(without.calls.some((c) => c.endsWith('build-android.mjs --no-update-token'))).toBe(true)
    const plain = fakeDeps(); completing(plain)
    executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps: plain })
    expect(plain.calls.some((c) => c.endsWith('build-android.mjs'))).toBe(true)
    expect(plain.calls.some((c) => c.includes('--no-update-token'))).toBe(false)
  })
  it('the dry run says no token is needed', () => {
    const deps = fakeDeps()
    executeRelease({ options: parseArgs(['0.2.0', '--dry-run']), root, node, feed, paths, deps })
    expect(deps.calls.join('\n')).toContain('public updates need no token')
  })
  it.each([
    { flag: false, proof: { sha: 'SHA', command: 'reference-tests-v1', result: 'passed' }, onMain: true, skipped: false },
    { flag: true, proof: { sha: 'OTHER', command: 'reference-tests-v1', result: 'passed' }, onMain: true, skipped: false },
    { flag: true, proof: { sha: 'SHA', command: 'reference-tests-v1', result: 'failed' }, onMain: true, skipped: false },
    { flag: true, proof: { sha: 'SHA', command: 'selective', result: 'passed' }, onMain: true, skipped: false },
    { flag: true, proof: { sha: 'SHA', command: 'reference-tests-v1', result: 'passed' }, onMain: false, skipped: false },
    { flag: true, proof: { sha: 'SHA', command: 'reference-tests-v1', result: 'passed' }, onMain: true, skipped: true },
    { flag: true, proof: { sha: 'SHA', command: 'reference-tests-v1', result: 'passed' }, onMain: true, skipped: false, bump: true }
  ])('only skips proven full tests on the exact main commit: %j', ({ flag, proof, onMain, skipped, bump }) => {
    const deps = fakeDeps(); completing(deps)
    if (!bump) for (const file of [paths.mobile, paths.mobilePackage, paths.desktop]) {
      deps.files.set(file, patchVersionText(deps.files.get(file), { version: '0.2.0' }))
    }
    deps.files.set('/repo/.release-cache/tests-green.json', JSON.stringify(proof))
    const run = deps.run
    deps.run = (cmd, args) => {
      const result = run(cmd, args)
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') return 'SHA'
      if (args[0] === 'merge-base' && !onMain) throw Error('not on main')
      return result
    }
    executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro', ...(flag ? ['--skip-tests-if-green'] : [])]), root, node, feed, paths, deps })
    expect(deps.calls.includes('pnpm test --maxWorkers=4')).toBe(!skipped)
    expect(deps.calls.includes('pnpm typecheck')).toBe(true)
  })
})

describe('the worker limit of the full test run', () => {
  // `pnpm test X` runs `vitest run X`; with a `--` before it, vitest takes the limit for a file name and drops it.
  it('reaches vitest', () => {
    const { filter, options } = parseCLI(['vitest', 'run', ...FULL_TEST_ARGS.slice(1)])
    expect(options.maxWorkers).toBe(4)
    expect(filter).toEqual([])
  })
  it('both scripts that run the whole suite use these arguments, and the notes name the same command', () => {
    const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../../${rel}`, import.meta.url)), 'utf8')
    for (const file of ['tools/release/release-lib.mjs', 'tools/release/test-green.mjs']) expect(read(file), file).toContain("run('pnpm', FULL_TEST_ARGS")
    for (const file of ['HANDOVER.md', 'docs/dev-setup.md']) {
      expect(read(file), file).toContain(`pnpm ${FULL_TEST_ARGS.join(' ')}`)
      expect(read(file), file).not.toContain('pnpm test -- ')
    }
  })
})

describe('the changelog heading', () => {
  const release = (deps, ...flags) => executeRelease({ options: parseArgs(['0.2.0', ...flags]), root, node, feed, paths, deps })

  it.each([
    ['still says next version', changelog('Next version', 'not released yet'), 'Next version'],
    ['has the version but no date', changelog('0.2.0', 'not released yet'), 'not released yet'],
    ['has the date but not the version', changelog('Next version', '2026-12-26'), 'Next version'],
    ['is the one of the release before', changelog('0.1.9', '2026-11-29'), '0.1.9'],
    ['cannot be found', 'export const RELEASE_NOTES = []', 'heading']
  ])('refuses a release before anything is written, built or published when it %s', (_, text, named) => {
    for (const flags of [['--temporary-build', '--build-dir', '/ro'], ['--publish', '--notes-file', 'notes.md']]) {
      const deps = fakeDeps()
      deps.files.set(notesFile, text)
      deps.files.set('/repo/notes.md', 'notes')
      const before = new Map(deps.files)
      expect(() => release(deps, ...flags)).toThrow(/release-notes\.ts/)
      expect(() => release(deps, ...flags)).toThrow(named)
      expect(deps.files).toEqual(before)
      expect(deps.calls.filter((c) => !c.startsWith('log ') && c !== 'git status --porcelain')).toEqual([])
    }
  })
  it('a dry run says so and goes on; with the right heading it says that too', () => {
    const waiting = fakeDeps()
    waiting.files.set(notesFile, changelog('Next version', 'not released yet'))
    release(waiting, '--dry-run')
    expect(waiting.calls.join('\n')).toMatch(/Changelog: .*Next version.*a real run would refuse/)
    const ready = fakeDeps()
    release(ready, '--dry-run')
    expect(ready.calls.join('\n')).toContain('Changelog: 0.2.0, 2026-11-30')
  })
  it.each(['2026-99-99', '2026-02-30', '2026-00-10', '2026-1-5'])('refuses a date that does not exist: %s', (date) => {
    expect(changelogProblem(changelog('0.2.0', date), '0.2.0')).toContain(date)
  })
  it('takes the last day of February in a leap year', () => {
    expect(changelogProblem(changelog('0.2.0', '2028-02-29'), '0.2.0')).toBeNull()
  })
  it('the handover tells to freeze the save check right after publishing', () => {
    const text = readFileSync(fileURLToPath(new URL('../../../HANDOVER.md', import.meta.url)), 'utf8')
    expect(text).toMatch(/[Rr]ight after publishing[^]{0,200}freeze-save-check\.mjs v<version>/)
  })
  it('refuses a forgotten heading further down as well', () => {
    const text = changelog('0.2.0', '2026-11-30').replace("'0.1.0', date: '2026-11-01'", "'Next version', date: 'not released yet'")
    expect(changelogProblem(text, '0.2.0')).toContain('Next version')
  })
  it('reads the real changelog: only the entry on top may still be waiting for its version', () => {
    const text = readFileSync(fileURLToPath(new URL('../../../apps/mobile/src/screens/more/release-notes.ts', import.meta.url)), 'utf8')
    const released = text.replace(/version: 'Next version', date: 'not released yet'/, "version: '99.0.0', date: '2026-12-26'").replace(/(RELEASE_NOTES = \[\s*\{ version: ')[^']+/, '$199.0.0')
    expect(changelogProblem(released, '99.0.0')).toBeNull()
  })
  it('the older Android script refuses the same way', () => {
    const script = readFileSync(fileURLToPath(new URL('../release-android.mjs', import.meta.url)), 'utf8')
    expect(script).toContain('changelogProblem(')
  })
})

describe('dry run', () => {
  it('prints the plan and the gh command, runs nothing but git status and writes nothing', () => {
    const deps = fakeDeps()
    const result = executeRelease({ options: parseArgs(['0.2.0', '--dry-run']), root, node, feed, paths, deps })
    const text = deps.calls.join('\n')
    expect(result.ghCommand).toContain('gh release create v0.2.0')
    expect(result.ghCommand).toContain('--repo o/r')
    expect(text).toContain('build-android.mjs')
    expect(deps.calls.filter((c) => !c.startsWith('log '))).toEqual(['git status --porcelain'])
    expect(JSON.parse(deps.files.get(paths.mobile)).expo.version).toBe('0.1.0')
  })
  it('lists no publish run without --publish', () => {
    const steps = planSteps({ options: parseArgs(['0.2.0']), root, node, feed })
    expect(steps.find((s) => s.id === 'publish').title).toContain('Not run')
  })
  it('exits 0 from the real CLI', () => {
    const script = fileURLToPath(new URL('../release.mjs', import.meta.url))
    const out = execFileSync(process.execPath, [script, '9.9.9', '--dry-run'], { cwd: fileURLToPath(new URL('../../../', import.meta.url)), encoding: 'utf8' })
    expect(out).toContain('gh release create v9.9.9')
    const bad = spawnSync(process.execPath, [script, '9.9.9', '--publish'], { encoding: 'utf8' })
    expect(bad.status).not.toBe(0)
  })
})

describe('checks', () => {
  it('refuses when a file is missing', () => {
    expect(() => checkArtifacts('/o', '0.2.0', (p) => !p.endsWith('latest.yml'))).toThrow('latest.yml')
    expect(checkArtifacts('/o', '0.2.0', () => true)).toHaveLength(4)
  })
  it('accepts a matching latest.yml and refuses wrong version or sha512', () => {
    expect(() => checkLatestYml(yml(), '0.2.0', 'SHA')).not.toThrow()
    expect(() => checkLatestYml(yml('OTHER'), '0.2.0', 'SHA')).toThrow('sha512')
    expect(() => checkLatestYml(yml('SHA', '0.1.0'), '0.2.0', 'SHA')).toThrow('version')
  })
  it('builds the gh command with all four files and the feed repo', () => {
    const [cmd, args] = ghCommand({ version: '0.2.0', files: ['a', 'b', 'c', 'd'], notesFile: 'n.md', feed })
    expect(cmd).toBe('gh')
    expect(args).toEqual(['release', 'create', 'v0.2.0', 'a', 'b', 'c', 'd', '--repo', 'o/r', '--title', 'v0.2.0', '--notes-file', 'n.md'])
  })
})

describe('real run with fakes', () => {
  it('removes the temporary worktree and restores the version files when the APK build fails', () => {
    const deps = fakeDeps({
      run: (cmd, args) => {
        deps.calls.push([cmd, ...args].join(' '))
        if (args.some((a) => String(a).endsWith('build-android.mjs'))) throw new Error('build failed')
        return ''
      }
    })
    expect(() => executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })).toThrow('build failed')
    expect(deps.calls).toContain('git worktree prune')
    expect(deps.calls).toContain('remove /ro')
    expect(deps.calls.some((c) => c.startsWith('git commit'))).toBe(false)
    expect(JSON.parse(deps.files.get(paths.mobile)).expo.version).toBe('0.1.0')
    expect(deps.calls.some((c) => c.startsWith('gh '))).toBe(false)
    expect(deps.calls.indexOf('pnpm --filter @ro-idle/mobile assets:copy')).toBeLessThan(deps.calls.indexOf('pnpm typecheck'))
  })
  it('refuses a dirty tree, an existing build dir and a missing secrets folder', () => {
    expect(() => executeRelease({ options: parseArgs(['0.2.0']), root, node, feed, paths, deps: fakeDeps({ run: (c, a) => (a[0] === 'status' ? ' M x' : '') }) })).toThrow('clean')
    const deps = fakeDeps()
    deps.files.set('/ro', 'dir')
    expect(() => executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })).toThrow('already exists')
    const noSecrets = fakeDeps()
    noSecrets.files.delete('/repo/secrets')
    expect(() => buildApkInWorktree({ buildDir: '/ro', root, outDir: '/o', version: '0.2.0', node, files: {}, deps: noSecrets })).toThrow('secrets/')
    expect(noSecrets.calls).toContain('remove /ro')
  })
  it('completes: builds, checks, commits locally and never runs gh without --publish', () => {
    const deps = fakeDeps()
    deps.run = (cmd, args) => {
      deps.calls.push([cmd, ...args].join(' '))
      if (args.some((a) => String(a).endsWith('build-android.mjs'))) deps.files.set('/ro/apps/mobile/android/app/build/outputs/apk/release/app-release.apk', 'apk')
      if (args.some((a) => String(a).endsWith('build-desktop.mjs'))) {
        for (const n of [names.setup, names.blockmap]) deps.files.set(`/repo/apps/desktop/release/${n}`, 'x')
        deps.files.set('/repo/apps/desktop/release/latest.yml', yml())
      }
      return ''
    }
    executeRelease({ options: parseArgs(['0.2.0', '--temporary-build', '--build-dir', '/ro']), root, node, feed, paths, deps })
    expect(deps.calls.some((c) => c.startsWith('git commit -m Release 0.2.0'))).toBe(true)
    expect(deps.calls.some((c) => c.startsWith('gh '))).toBe(false)
    expect(JSON.parse(deps.files.get(paths.mobile)).expo.android.versionCode).toBe(5)
    expect(deps.calls).toContain('git worktree prune')
  })
})

describe('cleanup of the temporary worktree', () => {
  it('removes secrets first, runs every step even when one throws, and surfaces the original build error', () => {
    const deps = fakeDeps({
      run: (cmd, args) => {
        deps.calls.push([cmd, ...args].join(' '))
        if (args.some((a) => String(a).endsWith('build-android.mjs'))) throw new Error('original build error')
        return ''
      },
      remove: (p) => { deps.calls.push(`remove ${p}`); if (p === '/ro/secrets') throw new Error('secrets busy') }
    })
    deps.files.set('/repo/assets-out', 'dir')
    let thrown
    try { buildApkInWorktree({ buildDir: '/ro', root, outDir: '/o', version: '0.2.0', node, files: {}, deps }) } catch (e) { thrown = e }
    expect(thrown.message).toBe('original build error')
    const calls = deps.calls
    expect(calls.indexOf('remove /ro/secrets')).toBeLessThan(calls.indexOf('remove /ro'))
    expect(calls).toContain('remove /ro')
    expect(calls).toContain('git worktree prune')
  })
  it('does not stop unrelated Gradle builds and prunes after Node removes the folder', () => {
    const deps = fakeDeps()
    deps.files.set('/ro/apps/mobile/android', 'dir')
    const errors = cleanupWorktree({ buildDir: '/ro', root, added: true, deps })
    expect(errors).toHaveLength(0)
    expect(deps.calls.some((c) => c.includes('--stop') || c.includes('worktree remove'))).toBe(false)
    expect(deps.calls.indexOf('remove /ro')).toBeLessThan(deps.calls.indexOf('git worktree prune'))
    expect(deps.calls).toContain('git worktree prune')
  })
  it('runs the cleanup from a termination signal handler only once', () => {
    let handler
    const deps = fakeDeps({ onSignal: (fn) => { handler = fn; return () => {} } })
    deps.run = (cmd, args) => { deps.calls.push([cmd, ...args].join(' ')); if (args[0] === 'worktree' && args[1] === 'add') handler(); return '' }
    deps.files.set('/repo/assets-out', 'x')
    try { buildApkInWorktree({ buildDir: '/ro', root, outDir: '/o', version: '0.2.0', node, files: {}, deps }) } catch {}
    expect(deps.calls.filter((c) => c === 'git worktree prune')).toHaveLength(1)
  })
})

describe('isMainModule', () => {
  it('matches the module path case-insensitively on Windows and rejects others', () => {
    const file = fileURLToPath(new URL('../release.mjs', import.meta.url))
    expect(isMainModule(new URL('../release.mjs', import.meta.url).href, file)).toBe(true)
    if (process.platform === 'win32') expect(isMainModule(new URL('../release.mjs', import.meta.url).href, file.toUpperCase())).toBe(true)
    expect(isMainModule(new URL('../release.mjs', import.meta.url).href, file + 'x')).toBe(false)
  })
})

describe('build-android --no-update-token gate', () => {
  it('deletes a stray ROIDLE_ALLOW_NO_UPDATE_TOKEN without the flag and sets it with the flag', () => {
    const base = { ROIDLE_ALLOW_NO_UPDATE_TOKEN: 'true', X: '1' }
    expect(buildEnv([], base).ROIDLE_ALLOW_NO_UPDATE_TOKEN).toBeUndefined()
    expect(buildEnv(['--no-update-token'], base).ROIDLE_ALLOW_NO_UPDATE_TOKEN).toBe('true')
    expect(buildEnv([], base)).toMatchObject({ X: '1', ROIDLE_REQUIRE_RELEASE: 'true' })
  })
})
