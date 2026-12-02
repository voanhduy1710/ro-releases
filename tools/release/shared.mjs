import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../../', import.meta.url))
export const mobile = path.join(root, 'apps/mobile')
export const signingFile = path.join(root, 'secrets/android-signing.env')
export const fingerprintFile = path.join(root, 'secrets/android-signing.sha256')
/**
 * Public repository where releases are published and apps look for updates; no read token required. Kept equal to
 * apps/mobile/app.config.js, apps/desktop/electron-builder.config.cjs and apps/desktop/src/main.ts (release-feed.test.ts).
 */
export const releaseFeed = { owner: 'voanhduy1710', repo: 'ro-releases' }
export const apk = path.join(mobile, 'android/app/build/outputs/apk/release/app-release.apk')
export const signingNames = ['ROIDLE_ANDROID_KEYSTORE_PATH', 'ROIDLE_ANDROID_KEYSTORE_PASSWORD', 'ROIDLE_ANDROID_KEY_ALIAS', 'ROIDLE_ANDROID_KEY_PASSWORD']

/** Commands run without a shell except Windows .cmd files, which use individually quoted PowerShell arguments. */
export function run(command, args = [], options = {}) {
  let executable = command
  let actualArgs = args
  if (process.platform === 'win32' && (command === 'pnpm' || command.endsWith('.bat') || command.endsWith('.cmd'))) {
    const quote = (value) => `'${String(value).replaceAll("'", "''")}'`
    executable = 'powershell.exe'
    actualArgs = ['-NoProfile', '-NonInteractive', '-Command', `& ${[command === 'pnpm' ? 'pnpm.cmd' : command, ...args].map(quote).join(' ')}; exit $LASTEXITCODE`]
  }
  const result = spawnSync(executable, actualArgs, { cwd: root, stdio: 'inherit', ...options })
  if (result.error || result.status !== 0) throw new Error(`${path.basename(command)} failed${result.status === null ? '' : ` (exit ${result.status})`}`)
  return result.stdout?.toString().trim() ?? ''
}

export function signingEnv(sourceRoot = root) {
  const env = { ...process.env }
  const text = readFileSync(path.join(sourceRoot, 'secrets/android-signing.env'), 'utf8')
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const at = line.indexOf('=')
    const key = line.slice(0, at).trim()
    if (at < 1 || !signingNames.includes(key)) throw new Error('Invalid key in android-signing.env')
    const value = line.slice(at + 1).trim()
    try { env[key] = value.startsWith('"') ? JSON.parse(value) : value }
    catch { throw new Error('Invalid quoted value in android-signing.env') }
  }
  if (signingNames.some((name) => typeof env[name] !== 'string' || env[name] === '')) throw new Error('Android signing environment is incomplete')
  // Local env files have outlived renamed/deleted workspaces. The key always lives in this checkout's secrets/.
  const keyName = path.posix.basename(env.ROIDLE_ANDROID_KEYSTORE_PATH.replaceAll('\\', '/'))
  if (!keyName || keyName === '.' || keyName === '..') throw new Error('Android keystore filename is invalid')
  env.ROIDLE_ANDROID_KEYSTORE_PATH = path.resolve(sourceRoot, 'secrets', keyName)
  return env
}

export function fail(error) {
  console.error(error instanceof Error ? error.message : 'Release command failed')
  process.exitCode = 1
}

/** True when this module is the one node was started with; compares real paths so junctions and 8.3 names still match. */
export function isMainModule(metaUrl, argv1 = process.argv[1]) {
  if (!argv1) return false
  const real = (file) => { try { return realpathSync.native(file) } catch { return path.resolve(file) } }
  const norm = (file) => (process.platform === 'win32' ? real(file).toLowerCase() : real(file))
  return norm(fileURLToPath(metaUrl)) === norm(argv1)
}
