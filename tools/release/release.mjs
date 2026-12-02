// One command for a release: node tools/release/release.mjs <x.y.z> [--dry-run] [--build-dir <short path>]
//   [--publish --notes-file <file>]. See docs/dev-setup.md. Never pushes; publishes only with --publish.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fail, fingerprintFile, isMainModule, releaseFeed, root, run, signingEnv } from './shared.mjs'
import { verifyFingerprint } from './fingerprint.mjs'
import { executeRelease, parseArgs } from './release-lib.mjs'
import { syncTree } from './cache-files.mjs'
import { timed } from './timing.mjs'

const listDir = (dir) => { try { return readdirSync(dir) } catch { return [] } }

export function productionDeps() {
  return {
    run: (command, args, options = {}) => run(command, args, { cwd: options.cwd, stdio: options.capture ? 'pipe' : 'inherit' }),
    exists: existsSync,
    readText: (file) => readFileSync(file, 'utf8'),
    writeText: (file, text) => writeFileSync(file, text),
    syncTree,
    lock: (dir) => {
      try { mkdirSync(dir) } catch { throw new Error(`Build cache is locked (${dir}); inspect the running release before removing a stale lock`) }
      return () => rmSync(dir, { recursive: true, force: true })
    },
    copySigning: (source, target) => {
      const env = signingEnv(source)
      const key = realpathSync.native(env.ROIDLE_ANDROID_KEYSTORE_PATH)
      const inside = path.relative(realpathSync.native(path.join(source, 'secrets')), key)
      if (inside.startsWith('..') || path.isAbsolute(inside)) throw new Error('Signing key must be inside secrets/')
      const dir = path.join(target, 'secrets')
      mkdirSync(dir, { recursive: true })
      const name = path.basename(key)
      cpSync(key, path.join(dir, name))
      cpSync(path.join(source, 'secrets/android-signing.sha256'), path.join(dir, 'android-signing.sha256'))
      const text = readFileSync(path.join(source, 'secrets/android-signing.env'), 'utf8')
        .replace(/^\s*ROIDLE_ANDROID_KEYSTORE_PATH\s*=.*$/m, `ROIDLE_ANDROID_KEYSTORE_PATH=${JSON.stringify(`secrets/${name}`)}`)
      writeFileSync(path.join(dir, 'android-signing.env'), text)
    },
    // Workspaces may junction generated art to the main checkout; copy bytes, not a privileged Windows symlink.
    copy: (from, to) => { mkdirSync(path.dirname(to), { recursive: true }); cpSync(from, to, { recursive: true, dereference: true }) },
    mkdirp: (dir) => mkdirSync(dir, { recursive: true }),
    remove: (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }),
    sha512: (file) => createHash('sha512').update(readFileSync(file)).digest('base64'),
    // Re-check the copied APK's signer against the stored fingerprint (build-android checked the original).
    verifyApk: (file) => {
      const env = signingEnv()
      const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT
      if (!sdk) throw new Error('Android SDK is not configured')
      const tools = path.join(sdk, 'build-tools')
      const name = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner'
      const signer = listDir(tools).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => path.join(tools, v, name)).find(existsSync)
      if (!signer) throw new Error('Android SDK build-tools apksigner is unavailable')
      verifyFingerprint(readFileSync(fingerprintFile, 'utf8').trim(), run(signer, ['verify', '--print-certs', file], { stdio: 'pipe', env }))
    },
    gradlew: process.platform === 'win32' ? 'gradlew.bat' : 'gradlew',
    // Ctrl+C or a kill during the worktree phase: clean up synchronously, then exit non-zero.
    onSignal: (cleanup) => {
      const handler = () => { try { cleanup() } finally { process.exit(1) } }
      process.on('SIGINT', handler)
      process.on('SIGTERM', handler)
      return () => { process.off('SIGINT', handler); process.off('SIGTERM', handler) }
    },
    log: (line) => console.log(line)
  }
}

if (isMainModule(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2))
    timed('release-total', () => executeRelease({
      options, root, node: process.execPath, feed: releaseFeed, deps: productionDeps(),
      paths: { mobile: path.join(root, 'apps/mobile/app.json'), mobilePackage: path.join(root, 'apps/mobile/package.json'), desktop: path.join(root, 'apps/desktop/package.json'),
        mobileRel: 'apps/mobile/app.json', mobilePackageRel: 'apps/mobile/package.json', desktopRel: 'apps/desktop/package.json' }
    }))
  } catch (error) { fail(error) }
}
