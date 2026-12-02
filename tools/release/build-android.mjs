import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { apk, fail, isMainModule, mobile, root, run, signingEnv, fingerprintFile } from './shared.mjs'
import { verifyFingerprint } from './fingerprint.mjs'
import { nativeCacheKey, nativePrebuildFlags } from './native-cache.mjs'
import { timed } from './timing.mjs'
import { verifyApkMetadata } from './apk-metadata.mjs'

/** The build's environment from the parsed arguments: only --no-update-token may enable ROIDLE_ALLOW_NO_UPDATE_TOKEN. */
export function buildEnv(args, base) {
  const env = { ...base, CI: '1', ROIDLE_REQUIRE_RELEASE: 'true', ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING: 'true' }
  // Legacy flag retained for callers; nothing reads it: public updates need no token and no build takes one.
  if (args.includes('--no-update-token')) env.ROIDLE_ALLOW_NO_UPDATE_TOKEN = 'true'
  else delete env.ROIDLE_ALLOW_NO_UPDATE_TOKEN // only the flag may enable it, never a stray shell variable
  return env
}

/**
 * Gradle's JS bundle task only tracks .js/.ts files inside apps/mobile: game-core/game-data, art, music and app.json
 * are not its inputs, so a retained build folder could ship an old bundle. Always re-run it (Metro's own cache keeps
 * it fast); the other tasks stay incremental. No signing daemon or configuration cache: credentials stay out of
 * serialized configuration.
 */
export const gradleArgs = [':app:createBundleReleaseJsAndAssets', '--rerun', 'assembleRelease', '--no-daemon', '--parallel', '--build-cache', '--max-workers=4', '-Dorg.gradle.configuration-cache=false', '-PreactNativeArchitectures=arm64-v8a']

if (isMainModule(import.meta.url)) try {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--dry-run' && arg !== '--no-update-token')) throw new Error('Usage: node tools/release/build-android.mjs [--dry-run] [--no-update-token]')
  if (args.includes('--dry-run')) console.log(`Would load android-signing.env and android-signing.sha256, copy assets, expo prebuild --clean --platform android, gradlew ${gradleArgs.join(' ')}, apksigner verify --print-certs against the stored fingerprint, then print APK size. No SDK commands run.`)
  else {
    const env = buildEnv(args, signingEnv())
    if (!existsSync(env.ROIDLE_ANDROID_KEYSTORE_PATH)) throw new Error('Release keystore does not exist')
    if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) throw new Error('Android SDK is not configured')
    const expectedFingerprint = readFileSync(fingerprintFile, 'utf8').trim()
    const buildTools = path.join(env.ANDROID_HOME || env.ANDROID_SDK_ROOT, 'build-tools')
    const signerName = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner'
    const signer = readdirSync(buildTools).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((version) => path.join(buildTools, version, signerName)).find((file) => existsSync(file))
    if (!signer) throw new Error('Android SDK build-tools apksigner is unavailable')
    const javaVersion = spawnSync('java', ['-version'], { encoding: 'utf8', env })
    if (javaVersion.status !== 0 || !/version "17(?:\.|\")/.test(javaVersion.stderr ?? '')) throw new Error('JDK 17 is required for the release build')
    timed('android-assets', () => run('pnpm', ['--filter', '@ro-idle/mobile', 'assets:copy'], { env }))
    const marker = path.join(root, '.release-cache/native-key')
    const key = nativeCacheKey(root)
    const clean = !existsSync(marker) || readFileSync(marker, 'utf8') !== key || !existsSync(path.join(mobile, 'android/gradlew'))
    console.log(`[native-cache] ${clean ? 'regenerating' : 'reusing'} Android outputs`)
    timed('android-prebuild', () => run('pnpm', ['--filter', '@ro-idle/mobile', 'exec', 'expo', 'prebuild', ...nativePrebuildFlags(clean), '--platform', 'android', '--no-install'], { env }))
    mkdirSync(path.dirname(marker), { recursive: true })
    writeFileSync(marker, key)
    timed('gradle-assemble', () => run(path.join(mobile, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), gradleArgs, { cwd: path.join(mobile, 'android'), env }))
    if (!existsSync(apk)) throw new Error('Gradle finished without a release APK')
    const certificate = run(signer, ['verify', '--print-certs', apk], { stdio: 'pipe', env })
    verifyFingerprint(expectedFingerprint, certificate)
    const config = JSON.parse(readFileSync(path.join(mobile, 'app.json'), 'utf8')).expo
    const aapt = path.join(path.dirname(signer), process.platform === 'win32' ? 'aapt2.exe' : 'aapt2')
    verifyApkMetadata({ packageName: config.android.package, version: config.version, versionCode: config.android.versionCode }, run(aapt, ['dump', 'badging', apk], { stdio: 'pipe', env }))
    console.log(`Release APK: ${apk} (${(statSync(apk).size / 1_048_576).toFixed(2)} MB); signing fingerprint verified`)
  }
} catch (error) { fail(error) }
