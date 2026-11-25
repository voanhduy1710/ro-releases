import { execFileSync, spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
const moduleUrl = new URL('../fingerprint.mjs', import.meta.url).href
const fingerprint = 'AB'.repeat(32)
describe('APK signing identity', () => {
  it('accepts keytool and apksigner forms of the same SHA-256 certificate', () => {
    const code = `import { verifyFingerprint, keyFingerprint } from ${JSON.stringify(moduleUrl)}; const expected = keyFingerprint('SHA256: ${fingerprint.match(/../g)!.join(':')}'); verifyFingerprint(expected, 'Signer #1 certificate SHA-256 digest: ${fingerprint.toLowerCase()}'); console.log(expected)`
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }).trim()).toBe(fingerprint)
  })
  it('accepts the build-tools 37 apksigner form', () => {
    const code = `import { verifyFingerprint } from ${JSON.stringify(moduleUrl)}; verifyFingerprint(${JSON.stringify(fingerprint)}, 'V3.0 Signer: certificate DN: CN=x\\nV3.0 Signer: certificate SHA-256 digest: ${fingerprint.toLowerCase()}')`
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', code]).status).toBe(0)
  })
  it('accepts the same certificate listed under both V3.0 and V3.1 (key rotation)', () => {
    const output = `V3.0 Signer: certificate SHA-256 digest: ${fingerprint.toLowerCase()}
V3.1 Signer: certificate SHA-256 digest: ${fingerprint}`
    const code = `import { verifyFingerprint } from ${JSON.stringify(moduleUrl)}; verifyFingerprint(${JSON.stringify(fingerprint)}, ${JSON.stringify(output)})`
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', code]).status).toBe(0)
  })
  it('rejects a different certificate or an APK with multiple signers', () => {
    for (const output of [`Signer #1 certificate SHA-256 digest: ${'CD'.repeat(32)}`, `V3.0 Signer: certificate SHA-256 digest: ${'CD'.repeat(32)}`, `V3.0 Signer: certificate SHA-256 digest: ${fingerprint}\nV3.1 Signer: certificate SHA-256 digest: ${'CD'.repeat(32)}`]) {
      const code = `import { verifyFingerprint } from ${JSON.stringify(moduleUrl)}; verifyFingerprint(${JSON.stringify(fingerprint)}, ${JSON.stringify(output)})`
      expect(spawnSync(process.execPath, ['--input-type=module', '-e', code]).status).not.toBe(0)
    }
  })
})
