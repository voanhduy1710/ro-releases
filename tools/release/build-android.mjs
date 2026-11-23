import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { apk, fail, mobile, run, signingEnv } from './shared.mjs'

try {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--dry-run')) throw new Error('Usage: node tools/release/build-android.mjs [--dry-run]')
  if (args.includes('--dry-run')) console.log('Would load android-signing.env, require update token, copy assets, expo prebuild --platform android, then gradlew assembleRelease. No SDK commands run.')
  else {
    const env = { ...signingEnv(), ROIDLE_REQUIRE_RELEASE: 'true', ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING: 'true' }
    if (!existsSync(env.ROIDLE_ANDROID_KEYSTORE_PATH)) throw new Error('Release keystore does not exist')
    if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) throw new Error('Android SDK is not configured')
    const javaVersion = spawnSync('java', ['-version'], { encoding: 'utf8', env })
    if (javaVersion.status !== 0 || !/version "17(?:\.|\")/.test(javaVersion.stderr ?? '')) throw new Error('JDK 17 is required for the release build')
    run('pnpm', ['--filter', '@ro-idle/mobile', 'assets:copy'], { env })
    run('pnpm', ['--filter', '@ro-idle/mobile', 'exec', 'expo', 'prebuild', '--platform', 'android', '--no-install'], { env })
    run(path.join(mobile, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), ['assembleRelease', '--no-daemon'], { cwd: path.join(mobile, 'android'), env })
    if (!existsSync(apk)) throw new Error('Gradle finished without a release APK')
    console.log(`Release APK: ${apk}`)
  }
} catch (error) { fail(error) }
