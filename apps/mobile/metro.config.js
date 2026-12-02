const { getDefaultConfig } = require('expo/metro-config')
const { limitCache } = require('./plugins/limited-cache.js')
const { limitReadFile } = require('./plugins/limited-read-file.js')
const { getConfig } = require('expo/config')
const { releaseCacheVersion } = require('./plugins/release-cache-key.js')

// Expo's default config already knows a pnpm workspace: it watches the repo root and follows the links to
// @ro-idle/game-core and @ro-idle/game-data, which are bundled straight from their TypeScript sources.
const config = getDefaultConfig(__dirname)
const { exp } = getConfig(__dirname, { isPublicConfig: true, skipSDKVersionRequirement: true })
config.cacheVersion = releaseCacheVersion(config.cacheVersion, exp, process.env)
// Background music is Opus in Ogg (tools/asset-extract/src/music.ts); Metro does not bundle .ogg by default.
if (!config.resolver.assetExts.includes('ogg')) config.resolver.assetExts.push('ogg')
if (process.platform === 'win32') {
  // The whole sprite manifest's cache reads fan out concurrently (>9,000 modules). Bound I/O on Windows.
  config.cacheStores = config.cacheStores.map((store) => limitCache(store))
  config.maxWorkers = 2
  limitReadFile()
}
module.exports = config
