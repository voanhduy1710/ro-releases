const { withAppBuildGradle } = require('expo/config-plugins')

// Expo's generated Android project signs release builds with its public debug key. This plugin adds a release
// key that Gradle reads from environment variables while it builds, so no key or password is ever written into
// the generated project. With ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING=true a missing value stops the build:
// an APK signed with the wrong key could not update the installed game.
const MARKER = 'roidle: release signing'

const DEBUG_KEY_BLOCK = `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
`

const RELEASE_KEY_BLOCK = `        // ${MARKER}, written by plugins/android-release-signing.js.
        release {
            enableV2Signing = true
            enableV3Signing = true
            def roidleKeystore = System.getenv('ROIDLE_ANDROID_KEYSTORE_PATH')
            if (roidleKeystore) {
                storeFile file(roidleKeystore)
                storePassword System.getenv('ROIDLE_ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ROIDLE_ANDROID_KEY_ALIAS')
                keyPassword System.getenv('ROIDLE_ANDROID_KEY_PASSWORD')
            }
        }
`

// The line inside buildTypes.release that picks the debug key, with the comment lines Expo puts above it.
const RELEASE_USES_DEBUG_KEY = /(\n        release \{\n(?:\s*\/\/[^\n]*\n)*)\s*signingConfig signingConfigs\.debug\n/

const RELEASE_USES_CHOSEN_KEY = `$1            signingConfig roidleReleaseSigning(signingConfigs)
`

const CHOOSE_KEY_FUNCTION = `
// ${MARKER}: the release key when its four variables are set, otherwise the debug key or a failed build.
def roidleReleaseSigning(signingConfigs) {
    def names = [
        'ROIDLE_ANDROID_KEYSTORE_PATH',
        'ROIDLE_ANDROID_KEYSTORE_PASSWORD',
        'ROIDLE_ANDROID_KEY_ALIAS',
        'ROIDLE_ANDROID_KEY_PASSWORD'
    ]
    def missing = names.findAll { !System.getenv(it) }
    def keystore = System.getenv('ROIDLE_ANDROID_KEYSTORE_PATH')
    if (missing.isEmpty() && !new File(keystore).isFile()) {
        missing = ["ROIDLE_ANDROID_KEYSTORE_PATH (no file at \${keystore})"]
    }
    if (missing.isEmpty()) {
        return signingConfigs.release
    }
    def required = System.getenv('ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING') == 'true'
    if (required || missing.size() < names.size()) {
        throw new GradleException("Android release signing is not fully set up. Missing: \${missing.join(', ')}")
    }
    return signingConfigs.debug
}
`

/** Returns the text of app/build.gradle with the release key added. Applying it twice changes nothing. */
function patchAppBuildGradle(contents) {
  if (contents.includes(MARKER)) {
    return contents
  }
  // A changed template must stop prebuild; guessing would leave release builds on the debug key.
  if (!contents.includes(DEBUG_KEY_BLOCK) || !RELEASE_USES_DEBUG_KEY.test(contents)) {
    throw new Error(
      "android-release-signing: Expo's app/build.gradle template changed; update the plugin before building."
    )
  }
  // The build type is changed first: the key block added afterwards is also a `release {` block.
  const withChosenKey = contents.replace(RELEASE_USES_DEBUG_KEY, RELEASE_USES_CHOSEN_KEY)
  const withReleaseKey = withChosenKey.replace(DEBUG_KEY_BLOCK, `${DEBUG_KEY_BLOCK}${RELEASE_KEY_BLOCK}`)
  return `${withReleaseKey.trimEnd()}\n${CHOOSE_KEY_FUNCTION}`
}

module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (gradle) => {
    if (gradle.modResults.language !== 'groovy') {
      throw new Error(`android-release-signing: expected a Groovy app/build.gradle, got ${gradle.modResults.language}`)
    }
    gradle.modResults.contents = patchAppBuildGradle(gradle.modResults.contents)
    return gradle
  })
}

module.exports.patchAppBuildGradle = patchAppBuildGradle
