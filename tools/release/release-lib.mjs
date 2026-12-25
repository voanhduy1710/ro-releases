// Logic of tools/release/release.mjs as importable functions; every side effect goes through an injected `deps`
// object so the tests can run the whole flow with a fake and nothing real is touched.
import path from 'node:path'
import { buildInCache } from './cached-build.mjs'
import { timed } from './timing.mjs'

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
/** Files that are not in git but a build needs; copied into the temporary worktree (secrets/ is mandatory). */
export const untrackedInputs = ['secrets', 'assets-out', 'packages/game-data/data']
export const defaultBuildDir = 'C:\\rob'
/** The whole test suite, for pnpm. No `--` before the limit: vitest would take it for a file name and use every core. */
export const FULL_TEST_ARGS = ['test', '--maxWorkers=4']

/** The changelog the app shows (More); its first entry is the release being made. */
export const changelogFile = 'apps/mobile/src/screens/more/release-notes.ts'

/** The headings of the changelog, newest first, read from its source: this script cannot import TypeScript. */
function changelogHeadings(text) {
  return [...text.matchAll(/\{\s*version:\s*(['"`])(.*?)\1\s*,\s*date:\s*(['"`])(.*?)\3/g)].map((found) => ({ version: found[2], date: found[4] }))
}

/** A day that exists, written 2026-12-25. */
function isDay(text) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : new Date(NaN)
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text)
}

/**
 * Why the changelog is not ready for this release, or null. New points are collected under "Next version, not released
 * yet"; that heading has to get the version and the date before the release, or players read it in the released app.
 */
export function changelogProblem(text, version) {
  const headings = changelogHeadings(text)
  const first = headings[0]
  if (first === undefined) return `no heading found in ${changelogFile}`
  const ready = (one) => VERSION.test(one.version) && isDay(one.date)
  if (first.version !== version || !ready(first)) return `${changelogFile} starts with "${first.version}, ${first.date}"; its first heading must be ${version} and the date of the release`
  const waiting = headings.find((one) => !ready(one))
  return waiting === undefined ? null : `${changelogFile} still has the heading "${waiting.version}, ${waiting.date}"`
}

export function parseVersion(text) {
  if (typeof text !== 'string' || !VERSION.test(text) || !text.split('.').map(Number).every(Number.isSafeInteger)) throw new Error('Version must be plain x.y.z')
  return text.split('.').map(Number)
}
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

export function parseArgs(argv) {
  const [version, ...rest] = argv
  parseVersion(version)
  const options = { version, publish: false, dryRun: false, notesFile: null, buildDir: defaultBuildDir, noUpdateToken: false, temporaryBuild: false, skipTestsIfGreen: false }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--publish') options.publish = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--no-update-token') options.noUpdateToken = true
    else if (arg === '--temporary-build') options.temporaryBuild = true
    else if (arg === '--skip-tests-if-green') options.skipTestsIfGreen = true
    else if (arg === '--notes-file') { options.notesFile = rest[++i]; if (!options.notesFile) throw new Error('--notes-file needs a file') }
    else if (arg === '--build-dir') { options.buildDir = rest[++i]; if (!options.buildDir) throw new Error('--build-dir needs a folder') }
    else throw new Error(`Unknown release option ${arg}`)
  }
  if (options.publish && !options.notesFile) throw new Error('--publish requires --notes-file pointing to reviewed release notes')
  return options
}

/**
 * Versions after the bump, for the three files that carry one: apps/mobile/app.json (expo.version + versionCode),
 * apps/mobile/package.json and apps/desktop/package.json. The current version is the highest of the three; a target
 * below it is refused. A file that lags behind (they disagree) is brought up to the target; versionCode rises only
 * when the app.json version actually changes, so re-running on an already prepared tree changes nothing.
 */
export function nextVersions({ mobileConfig, mobilePackage, desktopPackage, target }) {
  parseVersion(target)
  const found = [mobileConfig.expo.version, mobilePackage.version, desktopPackage.version]
  const current = found.reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b))
  if (compareVersions(target, current) < 0) throw new Error(`Cannot prepare an older version (current is ${current})`)
  const mobileChanges = mobileConfig.expo.version !== target
  const mobile = structuredClone(mobileConfig)
  mobile.expo.version = target
  if (mobileChanges) mobile.expo.android.versionCode += 1
  return {
    mobile, mobilePackage: { ...mobilePackage, version: target }, desktop: { ...desktopPackage, version: target },
    mobileChanges, desktopChanges: found.some((v) => v !== target), versionCode: mobile.expo.android.versionCode
  }
}

/**
 * Edit the version (and versionCode) in the file's own text, so nothing else in it is reformatted. The result is
 * parsed again and must hold exactly the wanted values.
 */
export function patchVersionText(text, { version, versionCode }) {
  const field = /("version"\s*:\s*)"[^"]*"/
  if (!field.test(text)) throw new Error('No "version" field to update')
  let out = text.replace(field, (_, key) => `${key}"${version}"`)
  if (versionCode !== undefined) {
    if (!/"versionCode"\s*:\s*\d+/.test(out)) throw new Error('No "versionCode" field to update')
    out = out.replace(/("versionCode"\s*:\s*)\d+/, (_, key) => `${key}${versionCode}`)
  }
  const parsed = JSON.parse(out)
  const got = parsed.expo?.version ?? parsed.version
  if (got !== version || (versionCode !== undefined && parsed.expo.android.versionCode !== versionCode)) throw new Error('Version update did not take effect')
  return out
}

export function artifactNames(version) {
  const setup = `RO-Idle-Setup-${version}.exe`
  return { apk: `RO-Idle-${version}.apk`, setup, blockmap: `${setup}.blockmap`, latest: 'latest.yml' }
}

/** Refuses to go on unless all four release files are in `dir`. */
export function checkArtifacts(dir, version, exists) {
  const names = artifactNames(version)
  const missing = Object.values(names).filter((name) => !exists(path.join(dir, name)))
  if (missing.length > 0) throw new Error(`Release files missing in ${dir}: ${missing.join(', ')}`)
  return Object.values(names).map((name) => path.join(dir, name))
}

/** latest.yml must name this version and carry the setup exe's own sha512 (base64), top level and in its file entry. */
export function checkLatestYml(text, version, setupSha512) {
  const field = (re) => re.exec(text)?.[1]?.trim().replace(/^['"]|['"]$/g, '')
  if (field(/^version:\s*(.+)$/m) !== version) throw new Error(`latest.yml version is not ${version}`)
  const setup = artifactNames(version).setup
  const entry = new RegExp(`-\\s*url:\\s*['"]?${setup.replaceAll('.', '\\.')}['"]?\\s*\\n\\s*sha512:\\s*(\\S+)`).exec(text)?.[1]
  if (entry !== setupSha512) throw new Error('latest.yml sha512 does not match the setup exe')
  const top = field(/^sha512:\s*(\S+)$/m)
  if (top !== undefined && top !== setupSha512) throw new Error('latest.yml top-level sha512 does not match the setup exe')
}

export function ghCommand({ version, files, notesFile, feed }) {
  return ['gh', ['release', 'create', `v${version}`, ...files, '--repo', `${feed.owner}/${feed.repo}`, '--title', `v${version}`, '--notes-file', notesFile]]
}
const show = (command, args) => [command, ...args.map((a) => (/\s/.test(a) ? `"${a}"` : a))].join(' ')

/** The steps in order, for the dry run. */
export function planSteps({ options, root, node, feed }) {
  const { version, buildDir, publish, notesFile } = options
  const out = path.join(root, 'release-out', version)
  const names = artifactNames(version)
  const files = Object.values(names).map((name) => path.join(out, name))
  const steps = [
    { id: 'clean', title: 'Check the working tree is clean (untracked files included)', command: 'git status --porcelain' },
    { id: 'bump', title: `Set ${version} in apps/mobile/app.json (+ versionCode), apps/mobile/package.json and apps/desktop/package.json`, command: null },
    { id: 'prepare-assets', title: 'Generate the art index before typecheck and tests', command: 'pnpm --filter @ro-idle/mobile assets:copy' },
    { id: 'verify', title: 'Typecheck and tests', command: 'pnpm typecheck && pnpm test' },
    { id: 'worktree', title: `Detached worktree at ${buildDir}; copy ${untrackedInputs.join(', ')} and the bumped version files into it`, command: `git worktree add --detach ${buildDir} HEAD` },
    { id: 'install', title: 'Install dependencies in the worktree', command: `pnpm install --frozen-lockfile (in ${buildDir})` },
    { id: 'apk', title: `Build and sign the APK, copy it to ${path.join(out, names.apk)}`, command: `${node} ${path.join(buildDir, 'tools/release/build-android.mjs')}${options.noUpdateToken ? ' --no-update-token' : ''}` },
    { id: 'cleanup', title: 'Always remove copied secrets; remove the temporary folder with Node and prune its registration', command: `Node rm (long paths supported), then git worktree prune` },
    { id: 'exe', title: `Build the exe here and copy setup, blockmap and latest.yml to ${out}`, command: `${node} ${path.join(root, 'tools/release/build-desktop.mjs')}` },
    { id: 'check', title: 'All four files present, APK fingerprint re-verified, latest.yml version and sha512 match the setup exe', command: null },
    { id: 'commit', title: `Local commit "Release ${version}" (never pushed)`, command: `git commit -m "Release ${version}" -- apps/mobile/app.json apps/mobile/package.json apps/desktop/package.json` }
  ]
  const [gh, ghArgs] = ghCommand({ version, files, notesFile: notesFile ?? '<notes-file>', feed })
  steps.push({ id: 'publish', title: publish ? 'Publish after checking the tag points at HEAD:' : 'Not run (publishing needs --publish --notes-file). The command for the owner:', command: show(gh, ghArgs) })
  steps.push({ id: 'tag', title: 'Owner tags and pushes (never done by this script)', command: `git tag v${version} && git push origin HEAD v${version}` })
  if (!options.temporaryBuild) {
    steps.find(s => s.id === 'worktree').title = `Reuse owned detached cache at ${buildDir}; checkout HEAD and mirror generated inputs (unchanged bytes keep timestamps)`
    steps.find(s => s.id === 'worktree').command = `git checkout --detach <release-HEAD> (in owned ${buildDir}; create detached worktree on first use)`
    steps.find(s => s.id === 'cleanup').title = 'Delete copied signing inputs immediately after APK; retain dependencies, native outputs and Metro caches'
    steps.find(s => s.id === 'cleanup').command = null
    steps.find(s => s.id === 'exe').title = `Build exe in the same cache at ${buildDir}; copy all three outputs`
    steps.find(s => s.id === 'exe').command = `${node} ${path.join(buildDir, 'tools/release/build-desktop.mjs')}`
  }
  if (options.skipTestsIfGreen) steps.find(s => s.id === 'verify').title = 'Typecheck always; skip tests only with a full reference-test pass recorded for this exact SHA on main'
  return steps
}

/**
 * Remove the temporary worktree. Every step runs on its own, so one failing does not skip the others; errors are
 * logged and returned, never thrown (a cleanup error must not replace the build error).
 */
export function cleanupWorktree({ buildDir, root, added, deps }) {
  const errors = []
  const step = (name, fn) => { try { fn() } catch (error) { errors.push(error); deps.log(`Cleanup step "${name}" failed: ${error instanceof Error ? error.message : error}`) } }
  // The copied secrets go first, before anything that could hang or fail.
  step('remove secrets', () => deps.remove(path.join(buildDir, 'secrets')))
  // Node handles Windows long paths. Git's worktree remove repeatedly failed on node_modules even with core.longpaths.
  // --no-daemon already stops this build's Gradle process; --stop would also stop unrelated builds using that Gradle version.
  step('remove folder', () => deps.remove(buildDir))
  step('worktree prune', () => deps.run('git', ['worktree', 'prune'], { cwd: root }))
  return errors
}

/** Build the APK in a short-path worktree; the worktree and the copied secrets are removed whatever happens. */
export function buildApkInWorktree({ buildDir, root, outDir, version, node, files, deps, noUpdateToken = false }) {
  if (deps.exists(buildDir)) throw new Error(`${buildDir} already exists; remove it or pass --build-dir`)
  let added = false
  let cleaned = false
  const cleanup = () => { if (!cleaned) { cleaned = true; cleanupWorktree({ buildDir, root, added, deps }) } }
  const stopListening = deps.onSignal?.(cleanup) ?? (() => {})
  try {
    deps.run('git', ['worktree', 'add', '--detach', buildDir, 'HEAD'], { cwd: root })
    added = true
    for (const rel of untrackedInputs) {
      if (deps.exists(path.join(root, rel))) deps.copy(path.join(root, rel), path.join(buildDir, rel))
      else if (rel === 'secrets') throw new Error('secrets/ is missing; the APK cannot be signed')
    }
    for (const [rel, text] of Object.entries(files)) deps.writeText(path.join(buildDir, rel), text)
    deps.run('pnpm', ['install', '--frozen-lockfile'], { cwd: buildDir })
    deps.run(node, [path.join(buildDir, 'tools/release/build-android.mjs'), ...(noUpdateToken ? ['--no-update-token'] : [])], { cwd: buildDir })
    const built = path.join(buildDir, 'apps/mobile/android/app/build/outputs/apk/release/app-release.apk')
    if (!deps.exists(built)) throw new Error('The worktree build finished without a release APK')
    deps.mkdirp(outDir)
    deps.copy(built, path.join(outDir, artifactNames(version).apk))
  } finally {
    stopListening()
    cleanup()
  }
}

/**
 * The whole release. `deps`: run, exists, readText, writeText, copy, mkdirp, remove, sha512 (file -> base64),
 * verifyApk (file -> throws), log. The gh command runs only when options.publish.
 */
export function executeRelease({ options, root, node, feed, paths, deps }) {
  const measure = (name, fn) => timed(name, fn, deps.log)
  const { version, dryRun, publish } = options
  const out = path.join(root, 'release-out', version)
  const names = artifactNames(version)
  const dirty = measure('check-clean-tree', () => deps.run('git', ['status', '--porcelain'], { cwd: root, capture: true }))
  const changelog = deps.readText(path.join(root, changelogFile))
  const unready = changelogProblem(changelog, version)
  const mobileConfig = JSON.parse(deps.readText(paths.mobile))
  const mobilePackage = JSON.parse(deps.readText(paths.mobilePackage))
  const desktopPackage = JSON.parse(deps.readText(paths.desktop))
  const next = nextVersions({ mobileConfig, mobilePackage, desktopPackage, target: version })
  const files = Object.values(names).map((name) => path.join(out, name))
  const [gh, ghArgs] = ghCommand({ version, files, notesFile: options.notesFile ?? '<notes-file>', feed })

  if (dryRun) {
    deps.log(`DRY RUN: release ${version}; nothing is built, written or published.`)
    deps.log(`Working tree: ${dirty ? 'DIRTY (a real run would refuse)' : 'clean'}`)
    deps.log(`Changelog: ${unready === null ? Object.values(changelogHeadings(changelog)[0]).join(', ') : `${unready} (a real run would refuse)`}`)
    deps.log(`Versions: app.json ${mobileConfig.expo.version} -> ${version} (versionCode ${mobileConfig.expo.android.versionCode} -> ${next.versionCode}), mobile package.json ${mobilePackage.version} -> ${version}, desktop package.json ${desktopPackage.version} -> ${version}`)
    deps.log('Update token: none (public updates need no token; no build reads one)')
    deps.log(`Build dir ${options.buildDir}: ${deps.exists(options.buildDir) ? 'exists (ownership and cleanliness checked on real run)' : 'free'}`)
    planSteps({ options, root, node, feed }).forEach((step, i) => deps.log(`${i + 1}. ${step.title}${step.command ? `\n     ${step.command}` : ''}`))
    return { ghCommand: show(gh, ghArgs) }
  }

  if (dirty) throw new Error('Release requires a clean working tree, including untracked files')
  if (unready !== null) throw new Error(`Changelog not ready: ${unready}. Change it, commit, and run again`)
  if (publish) {
    if (next.mobileChanges || next.desktopChanges) throw new Error('Prepare this version first (run without --publish), then commit and tag it')
    if (!deps.exists(path.resolve(root, options.notesFile))) throw new Error('--notes-file does not exist')
    const head = deps.run('git', ['rev-parse', 'HEAD'], { cwd: root, capture: true })
    const tagged = deps.run('git', ['rev-parse', `v${version}^{commit}`], { cwd: root, capture: true })
    if (tagged !== head) throw new Error('The release tag must point at the current commit')
    // The files built by the preparing run are reused; they are verified again below before anything is published.
    checkArtifacts(out, version, deps.exists)
  } else {
    if (options.temporaryBuild && deps.exists(options.buildDir)) throw new Error(`${options.buildDir} already exists; remove it or pass --build-dir`)
    const originals = { mobile: deps.readText(paths.mobile), mobilePackage: deps.readText(paths.mobilePackage), desktop: deps.readText(paths.desktop) }
    const mobileText = patchVersionText(originals.mobile, { version, versionCode: next.versionCode })
    const mobilePackageText = patchVersionText(originals.mobilePackage, { version })
    const desktopText = patchVersionText(originals.desktop, { version })
    let done = false
    try {
      measure('prepare-version', () => {
        deps.writeText(paths.mobile, mobileText)
        deps.writeText(paths.mobilePackage, mobilePackageText)
        deps.writeText(paths.desktop, desktopText)
      })
      // A fresh checkout has no generated art index; typecheck and app tests import it.
      measure('prepare-assets', () => deps.run('pnpm', ['--filter', '@ro-idle/mobile', 'assets:copy'], { cwd: root }))
      measure('typecheck', () => deps.run('pnpm', ['typecheck'], { cwd: root }))
      // Compare against the original clean checkout SHA; the release-only version edits happen above.
      const head = deps.run('git', ['rev-parse', 'HEAD'], { cwd: root, capture: true })
      const marker = path.join(root, '.release-cache/tests-green.json')
      let green = false
      // A version bump creates a different release commit; proof for the pre-bump SHA cannot cover that tree.
      if (options.skipTestsIfGreen && !next.mobileChanges && !next.desktopChanges && deps.exists(marker)) {
        try { const record = JSON.parse(deps.readText(marker)); green = record.sha === head && record.command === 'reference-tests-v1' && record.result === 'passed' } catch { /* invalid proof: run tests */ }
      }
      if (green) {
        try { deps.run('git', ['merge-base', '--is-ancestor', head, 'main'], { cwd: root, capture: true }) } catch { green = false }
      }
      if (green) deps.log(`[timing] tests duration=0.000s status=skipped exact-green-sha=${head}`)
      else measure('tests', () => deps.run('pnpm', FULL_TEST_ARGS, { cwd: root }))
      deps.mkdirp(out)
      const build = { buildDir: options.buildDir, root, outDir: out, version, node, deps, noUpdateToken: options.noUpdateToken, files: { 'apps/mobile/app.json': mobileText, 'apps/mobile/package.json': mobilePackageText, 'apps/desktop/package.json': desktopText } }
      if (!options.temporaryBuild) buildInCache(build)
      else {
        buildApkInWorktree(build)
        deps.run(node, [path.join(root, 'tools/release/build-desktop.mjs')], { cwd: root })
        const release = path.join(root, 'apps/desktop/release')
        for (const name of [names.setup, names.blockmap, names.latest]) {
          if (!deps.exists(path.join(release, name))) throw new Error(`The exe build finished without ${name}`)
          deps.copy(path.join(release, name), path.join(out, name))
        }
      }
      checkArtifacts(out, version, deps.exists)
      measure('verify-artifacts', () => verifyAll(out, version, deps))
      if (next.mobileChanges || next.desktopChanges) {
        measure('commit-version', () => deps.run('git', ['commit', '-m', `Release ${version}`, '--', paths.mobileRel, paths.mobilePackageRel, paths.desktopRel], { cwd: root }))
      } else deps.log('Version already committed; rebuilt without an empty version commit.')
      done = true
    } finally {
      // A failed run leaves the tree as it was found (it was clean, so only the two version files can have changed).
      if (!done) { deps.writeText(paths.mobile, originals.mobile); deps.writeText(paths.mobilePackage, originals.mobilePackage); deps.writeText(paths.desktop, originals.desktop) }
    }
  }
  if (publish) measure('verify-artifacts', () => verifyAll(out, version, deps))
  deps.log(`Release files in ${out}`)
  if (publish) measure('publish', () => deps.run(gh, ghArgs, { cwd: root }))
  else {
    deps.log('Prepared and committed locally; nothing pushed. To publish, tag and push yourself, then:')
    deps.log(`  git tag v${version} && git push origin HEAD v${version}`)
    deps.log(`  ${show(gh, [...ghArgs.slice(0, -1), '<reviewed-notes.md>'])}`)
    deps.log('or re-run with --publish --notes-file <reviewed-notes.md> after tagging.')
  }
  return { ghCommand: show(gh, ghArgs) }
}

function verifyAll(out, version, deps) {
  const names = artifactNames(version)
  deps.verifyApk(path.join(out, names.apk))
  checkLatestYml(deps.readText(path.join(out, names.latest)), version, deps.sha512(path.join(out, names.setup)))
}
