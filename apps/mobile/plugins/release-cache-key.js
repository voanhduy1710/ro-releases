const { createHash } = require('node:crypto')

const ordered = (value) => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value

/** Expo inlines APP_MANIFEST into expo-constants; its transform must not survive a public config change. */
function releaseCacheVersion(base, config, env) {
  const { _internal, ...publicConfig } = config
  const publicEnv = Object.fromEntries(Object.entries(env).filter(([key]) => key === 'APP_MANIFEST' || key.startsWith('EXPO_PUBLIC_')))
  const hash = createHash('sha256').update(JSON.stringify(ordered({ publicConfig, publicEnv }))).digest('hex')
  return `${base}:roidle-public-config:${hash}`
}
module.exports = { releaseCacheVersion }
