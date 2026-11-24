import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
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
    console.log(`Release ${version}; publish: ${publish}\nCheck clean tree; prepare version; pnpm typecheck; pnpm test; build-android.mjs${publish ? `; verify the local tag is HEAD; gh release create --repo ${releaseFeed.owner}/${releaseFeed.repo}` : '; report APK (no publish)'}`)
  } else {
    if (run('git', ['status', '--porcelain'], { stdio: 'pipe' })) throw new Error('Release requires a clean working tree, including untracked files')
    const configFile = path.join(mobile, 'app.json')
    const config = JSON.parse(readFileSync(configFile, 'utf8'))
    if (publish) {
      if (config.expo.version !== version) throw new Error('Prepare this version first, then commit and tag it before publishing')
      if (!notesFile || !existsSync(path.resolve(root, notesFile))) throw new Error('Publishing requires --notes-file pointing to reviewed release notes')
      const head = run('git', ['rev-parse', 'HEAD'], { stdio: 'pipe' })
      const tagged = run('git', ['rev-parse', `v${version}^{commit}`], { stdio: 'pipe' })
      if (tagged !== head) throw new Error('The release tag must point at the current commit')
    } else if (config.expo.version !== version) {
      const a = version.split('.').map(Number)
      const b = config.expo.version.split('.').map(Number)
      const first = a.findIndex((part, index) => part !== b[index])
      if (first < 0 || a[first] < b[first]) throw new Error('Cannot prepare an older version')
      config.expo.version = version
      config.expo.android.versionCode += 1
      writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n')
    }
    run('pnpm', ['typecheck'])
    run('pnpm', ['test'])
    run(process.execPath, [path.join(root, 'tools/release/build-android.mjs')])
    // Published to the releases-only repository (the source tag was checked above; that repository has no code).
    if (publish) run('gh', ['release', 'create', `v${version}`, apk, '--repo', `${releaseFeed.owner}/${releaseFeed.repo}`, '--title', `v${version}`, '--notes-file', path.resolve(root, notesFile)])
    else console.log('APK prepared. Commit the version, tag and push it yourself when ready; publication needs --publish --notes-file. This script never pushes.')
  }
} catch (error) { fail(error) }
