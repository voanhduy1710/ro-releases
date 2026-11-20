const { getDefaultConfig } = require('expo/metro-config')

// Expo's default config already knows a pnpm workspace: it watches the repo root and follows the links to
// @ro-idle/game-core and @ro-idle/game-data, which are bundled straight from their TypeScript sources.
module.exports = getDefaultConfig(__dirname)
