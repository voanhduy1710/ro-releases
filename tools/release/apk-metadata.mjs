/** Fail closed if incremental native output has stale version fields or no launcher icon. */
export function verifyApkMetadata(expected, output) {
  const header = /^package: (.+)$/m.exec(output)?.[1] ?? ''
  const field = (name) => new RegExp(`(?:^| )${name}='([^']*)'`).exec(header)?.[1]
  if (field('name') !== expected.packageName || field('versionName') !== expected.version || field('versionCode') !== String(expected.versionCode)) {
    throw new Error('APK package/version does not match the release configuration')
  }
  if (!/^application-icon-\d+:\s*'[^']+'/m.test(output)) throw new Error('APK launcher icon is missing')
}
