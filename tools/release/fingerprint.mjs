/** Canonical certificate identity; accept only a complete SHA-256 digest, never a partial match. */
export function keyFingerprint(output) {
  const match = /SHA256:\s*([A-Fa-f0-9:]+)/.exec(output)
  if (!match) throw new Error('Keytool did not report a SHA-256 certificate fingerprint')
  return normalizeFingerprint(match[1])
}
function normalizeFingerprint(value) {
  const digest = value.trim().replaceAll(':', '').toUpperCase()
  if (!/^[A-F0-9]{64}$/.test(digest)) throw new Error('Invalid SHA-256 certificate fingerprint')
  return digest
}
export function verifyFingerprint(expected, output) {
  const signers = [...output.matchAll(/Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]+)/g)]
  if (signers.length !== 1 || normalizeFingerprint(signers[0][1]) !== normalizeFingerprint(expected)) throw new Error('APK signing certificate does not match the stored release fingerprint')
}
