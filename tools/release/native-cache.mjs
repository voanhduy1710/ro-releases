import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/** Regenerate native scaffolding when native config/dependencies/plugins change; version-only bumps can be applied in place. */
export function nativeCacheKey(root) {
  const hash = createHash('sha256')
  const add = (rel) => { hash.update(rel); hash.update(readFileSync(path.join(root, rel))) }
  const config = JSON.parse(readFileSync(path.join(root, 'apps/mobile/app.json'), 'utf8'))
  delete config.expo.version
  delete config.expo.android.versionCode
  hash.update(JSON.stringify(config))
  for (const rel of ['pnpm-lock.yaml', 'apps/mobile/app.config.js']) add(rel)
  for (const file of readdirSync(path.join(root, 'apps/mobile/assets'), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (file.isFile()) add(`apps/mobile/assets/${file.name}`)
  }
  for (const file of readdirSync(path.join(root, 'apps/mobile/plugins')).sort()) if (!file.endsWith('.test.ts')) add(`apps/mobile/plugins/${file}`)
  return hash.digest('hex')
}
