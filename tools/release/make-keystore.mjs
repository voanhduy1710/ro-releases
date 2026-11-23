import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fail, root, run, signingFile, fingerprintFile } from './shared.mjs'
import { keyFingerprint } from './fingerprint.mjs'

try {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--dry-run')) throw new Error('Usage: node tools/release/make-keystore.mjs [--dry-run]')
  if (args.includes('--dry-run')) console.log('Would create secrets/ro-idle-release.keystore, secrets/android-signing.env and secrets/android-signing.sha256; existing files are never replaced.')
  else {
    const keystore = path.join(root, 'secrets/ro-idle-release.keystore')
    if (existsSync(keystore) || existsSync(signingFile) || existsSync(fingerprintFile)) throw new Error('Signing files already exist; keep and back them up instead of replacing them')
    mkdirSync(path.dirname(keystore), { recursive: true })
    const password = randomBytes(32).toString('hex')
    const values = { ROIDLE_ANDROID_KEYSTORE_PATH: keystore, ROIDLE_ANDROID_KEYSTORE_PASSWORD: password, ROIDLE_ANDROID_KEY_ALIAS: 'ro-idle', ROIDLE_ANDROID_KEY_PASSWORD: password }
    // Keep the password safely on disk before creating the key, including if keytool or the disk later fails.
    writeFileSync(signingFile, Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n', { flag: 'wx', mode: 0o600 })
    run('keytool', ['-genkeypair', '-noprompt', '-storetype', 'PKCS12', '-keystore', keystore,
      '-alias', 'ro-idle', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=RO Idle',
      '-storepass:env', 'ROIDLE_NEW_KEY_PASSWORD', '-keypass:env', 'ROIDLE_NEW_KEY_PASSWORD'], { env: { ...process.env, ROIDLE_NEW_KEY_PASSWORD: password } })
    const cert = run('keytool', ['-J-Duser.language=en', '-list', '-v', '-keystore', keystore, '-alias', 'ro-idle', '-storepass:env', 'ROIDLE_NEW_KEY_PASSWORD'], { stdio: 'pipe', env: { ...process.env, ROIDLE_NEW_KEY_PASSWORD: password } })
    writeFileSync(fingerprintFile, keyFingerprint(cert) + '\n', { flag: 'wx', mode: 0o600 })
    console.log('Signing key and fingerprint created. Back up all three secrets files securely; every app update must use this same key.')
  }
} catch (error) { fail(error) }
