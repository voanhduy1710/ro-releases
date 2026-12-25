import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { changelogFile, changelogProblem } from './release-lib.mjs'
import { apk, fail, mobile, releaseFeed, root, run } from './shared.mjs'

try {
  const [version, ...args] = process.argv.slice(2)
  if (!version || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) || !version.split('.').map(Number).every(Number.isSafeInteger)) throw new Error('Version must be plain x.y.z')
  const publish = args.includes('--publish')
  const dryRun = args.includes('--dry-run')
  let notesFile = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--notes-file') { notesFile = args[++i]; if (!notesFile) throw new Error('--notes-file needs a file'); continue }
    if (args[i] !== '--publish' && args[i] !== '--dry-run') throw new Error('Unknown release option')
  }
  if (dryRun) {
    console.log(`Release ${version}; publish: ${publish}\nCheck clean tree; all three versions equal (no bump here, use release.mjs); changelog heading is this version; pnpm typecheck; pnpm test; build-android.mjs${publish ? `; verify the local tag is HEAD; gh release create --repo ${releaseFeed.owner}/${releaseFeed.repo}` : '; report APK (no publish)'}`)
  } else {
    if (run('git', ['status', '--porcelain'], { stdio: 'pipe' })) throw new Error('Release requires a clean working tree, including untracked files')
    const configFile = path.join(mobile, 'app.json')
    const config = JSON.parse(readFileSync(configFile, 'utf8'))
    // The version lives in three files; this older script no longer bumps them (release.mjs does, all together).
    const versions = [config.expo.version, JSON.parse(readFileSync(path.join(mobile, 'package.json'), 'utf8')).version, JSON.parse(readFileSync(path.join(root, 'apps/desktop/package.json'), 'utf8')).version]
    if (versions.some((v) => v !== version)) throw new Error(`app.json, apps/mobile/package.json and apps/desktop/package.json must all be ${version}; bump them together with tools/release/release.mjs`)
    const unready = changelogProblem(readFileSync(path.join(root, changelogFile), 'utf8'), version)
    if (unready !== null) throw new Error(`Changelog not ready: ${unready}. Change it, commit, and run again`)
    if (publish) {
      if (!notesFile || !existsSync(path.resolve(root, notesFile))) throw new Error('Publishing requires --notes-file pointing to reviewed release notes')
      const head = run('git', ['rev-parse', 'HEAD'], { stdio: 'pipe' })
      const tagged = run('git', ['rev-parse', `v${version}^{commit}`], { stdio: 'pipe' })
      if (tagged !== head) throw new Error('The release tag must point at the current commit')
    }
    run('pnpm', ['typecheck'])
    run('pnpm', ['test'])
    run(process.execPath, [path.join(root, 'tools/release/build-android.mjs')])
    // Published to the public repository named by releaseFeed (the source tag was checked above).
    if (publish) run('gh', ['release', 'create', `v${version}`, apk, '--repo', `${releaseFeed.owner}/${releaseFeed.repo}`, '--title', `v${version}`, '--notes-file', path.resolve(root, notesFile)])
    else console.log('APK prepared. Commit the version, tag and push it yourself when ready; publication needs --publish --notes-file. This script never pushes.')
  }
} catch (error) { fail(error) }
