/** Releases use plain semver triples; prerelease tags and unsafe integers are never install candidates. */
function parts(version: string): number[] | null {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null
  const numbers = version.split('.').map(Number)
  return numbers.every(Number.isSafeInteger) ? numbers : null
}

export function isNewer(candidate: string, installed: string): boolean {
  const a = parts(candidate)
  const b = parts(installed)
  if (a === null || b === null) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i]! > b[i]!
  }
  return false
}

export const isReleaseVersion = (version: string): boolean => parts(version) !== null
