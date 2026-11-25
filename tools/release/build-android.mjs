import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { apk, fail, mobile, run, signingEnv, fingerprintFile } from './shared.mjs'
import { verifyFingerprint } from './fingerprint.mjs'

/** The build's environment from the parsed arguments: only --no-update-token may enable ROIDLE_ALLOW_NO_UPDATE_TOKEN. */
export function buildEnv(args, base) {
  const env = { ...base, ROIDLE_REQUIRE_RELEASE: 'true', ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING: 'true' }
  // Without secrets/update-token.txt the release build is refused, unless --no-update-token says the APK may go without self-update.
  if (args.includes('--no-update-token')) env.ROIDLE_ALLOW_NO_UPDATE_TOKEN = 'true'
  else delete env.ROIDLE_ALLOW_NO_UPDATE_TOKEN // only the flag may enable it, never a stray shell variable
  return env
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--dry-run' && arg !== '--no-update-token')) throw new Error('Usage: node tools/release/build-android.mjs [--dry-run] [--no-update-token]')
  if (args.includes('--dry-run')) console.log('Would load android-signing.env and android-signing.sha256, copy assets, expo prebuild --clean --platform android, gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a, apksigner verify --print-certs against the stored fingerprint, then print APK size. No SDK commands run.')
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
    run('pnpm', ['--filter', '@ro-idle/mobile', 'assets:copy'], { env })
    run('pnpm', ['--filter', '@ro-idle/mobile', 'exec', 'expo', 'prebuild', '--clean', '--platform', 'android', '--no-install'], { env })
    run(path.join(mobile, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), ['assembleRelease', '--no-daemon', '-PreactNativeArchitectures=arm64-v8a'], { cwd: path.join(mobile, 'android'), env })
    if (!existsSync(apk)) throw new Error('Gradle finished without a release APK')
    const certificate = run(signer, ['verify', '--print-certs', apk], { stdio: 'pipe', env })
    verifyFingerprint(expectedFingerprint, certificate)
    console.log(`Release APK: ${apk} (${(statSync(apk).size / 1_048_576).toFixed(2)} MB); signing fingerprint verified`)
  }
} catch (error) { fail(error) }
