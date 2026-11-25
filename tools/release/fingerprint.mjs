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
  // build-tools <= 36 print "Signer #1 certificate ..."; build-tools 37 print "V3.0 Signer: certificate ..." instead.
  const signers = [...output.matchAll(/(?:Signer #\d+|V\d+(?:\.\d+)? Signer(?: #\d+)?:) certificate SHA-256 digest:\s*([a-fA-F0-9]+)/g)]
  // After a key rotation the same certificate is listed under both V3.0 and V3.1; only distinct certificates count as multiple signers.
  const digests = new Set(signers.map((signer) => normalizeFingerprint(signer[1])))
  if (digests.size !== 1 || !digests.has(normalizeFingerprint(expected))) throw new Error('APK signing certificate does not match the stored release fingerprint')
}
