import path from 'node:path'
import { artifactNames } from './release-lib.mjs'
import { timed } from './timing.mjs'
import { gameArtMirrorOptions } from './cache-files.mjs'

/** Only a cache created by this tool for this repository may be reused. Never delete a build worktree. */
export function buildInCache({ buildDir, root, outDir, version, node, files, deps, noUpdateToken }) {
  const measure = (name, fn) => timed(name, fn, deps.log)
  const normalized = path.resolve(buildDir)
  const relative = path.relative(path.resolve(root), normalized)
  if (normalized === path.parse(normalized).root || relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    throw new Error('Build cache must be outside the source checkout and cannot be a drive root')
  }
  const releaseLock = deps.lock(buildDir + '.release-lock')
  const secrets = path.join(buildDir, 'secrets')
  let owned = false
  let versionsTouched = false
  let primaryError
  const clearSecrets = () => { if (owned) deps.remove(secrets) }
  const stopListening = deps.onSignal?.(() => {
    try {
      clearSecrets()
      if (versionsTouched) deps.run('git', ['restore', '--', ...Object.keys(files)], { cwd: buildDir })
    } finally { releaseLock() }
  }) ?? (() => {})
  try {
    measure('worktree', () => {
      const common = deps.run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, capture: true })
      const head = deps.run('git', ['rev-parse', 'HEAD'], { cwd: root, capture: true })
      const marker = path.join(buildDir, '.release-cache/owner.json')
      if (deps.exists(buildDir)) {
        if (!deps.exists(marker) || JSON.parse(deps.readText(marker)).common !== common) throw new Error('Build folder is not an owned release cache; choose another --build-dir')
        const actual = deps.run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: buildDir, capture: true })
        if (actual !== common) throw new Error('Build cache belongs to another repository')
        owned = true
        clearSecrets() // Recover copied secrets from an interrupted run, before checkout/install.
        if (deps.run('git', ['status', '--porcelain'], { cwd: buildDir, capture: true })) throw new Error('Build cache has local changes; inspect them before rebuilding')
        deps.run('git', ['checkout', '--detach', head], { cwd: buildDir })
      } else {
        deps.run('git', ['worktree', 'add', '--detach', buildDir, head], { cwd: root })
        owned = true
        deps.mkdirp(path.dirname(marker))
        deps.writeText(marker, JSON.stringify({ common }))
      }
      for (const rel of ['assets-out', 'packages/game-data/data']) {
        const from = path.join(root, rel)
        if (!deps.exists(from)) throw new Error(`Required build input ${rel} is missing`)
        // Screenshots, profile dumps and prior benchmark workspaces in assets-out are not app inputs.
        const mirror = rel === 'assets-out' ? gameArtMirrorOptions(JSON.parse(deps.readText(path.join(from, 'manifest.json')))) : {}
        deps.syncTree(from, path.join(buildDir, rel), mirror)
      }
      versionsTouched = true
      for (const [rel, text] of Object.entries(files)) deps.writeText(path.join(buildDir, rel), text)
    })
    measure('install', () => deps.run('pnpm', ['install', '--frozen-lockfile'], { cwd: buildDir }))
    try {
      deps.copySigning(root, buildDir)
      measure('apk', () => deps.run(node, [path.join(buildDir, 'tools/release/build-android.mjs'), ...(noUpdateToken ? ['--no-update-token'] : [])], { cwd: buildDir }))
      const built = path.join(buildDir, 'apps/mobile/android/app/build/outputs/apk/release/app-release.apk')
      if (!deps.exists(built)) throw new Error('The cache build finished without a release APK')
      deps.mkdirp(outDir)
      deps.copy(built, path.join(outDir, artifactNames(version).apk))
    } finally { measure('remove-signing-inputs', clearSecrets) }
    measure('exe', () => deps.run(node, [path.join(buildDir, 'tools/release/build-desktop.mjs')], { cwd: buildDir }))
    const names = artifactNames(version)
    for (const name of [names.setup, names.blockmap, names.latest]) {
      const built = path.join(buildDir, 'apps/desktop/release', name)
      if (!deps.exists(built)) throw new Error(`The exe build finished without ${name}`)
      deps.copy(built, path.join(outDir, name))
    }
  } catch (error) { primaryError = error; throw error }
  finally {
    stopListening()
    try {
      clearSecrets()
      if (versionsTouched) deps.run('git', ['restore', '--', ...Object.keys(files)], { cwd: buildDir })
    } catch (error) {
      if (!primaryError) throw error
      deps.log(`Cache cleanup failed: ${error.message}`)
    } finally { releaseLock() }
  }
}
