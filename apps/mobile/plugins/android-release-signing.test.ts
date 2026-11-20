import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { expoTemplateFile } from './expo-template-file.ts'

const require = createRequire(import.meta.url)
const { patchAppBuildGradle } = require('./android-release-signing.js') as {
  patchAppBuildGradle(contents: string): string
}

const template = expoTemplateFile('package/android/app/build.gradle')

describe('android release signing plugin', () => {
  it('adds the release key to the current build.gradle template of Expo', () => {
    const patched = patchAppBuildGradle(template)
    expect(patched).toContain("System.getenv('ROIDLE_ANDROID_KEYSTORE_PATH')")
    expect(patched).toContain('signingConfig roidleReleaseSigning(signingConfigs)')
    expect(patched.match(/def roidleReleaseSigning\(/g)).toHaveLength(1)
    // Only the debug build type may still name the debug key directly.
    expect(patched.match(/signingConfig signingConfigs\.debug\n/g)).toHaveLength(1)
  })

  it('changes nothing when applied a second time', () => {
    const once = patchAppBuildGradle(template)
    expect(patchAppBuildGradle(once)).toBe(once)
  })

  it('refuses a template whose release build no longer names the debug key', () => {
    const changed = template.replaceAll('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.other')
    expect(() => patchAppBuildGradle(changed)).toThrow(/template changed/)
  })
})
