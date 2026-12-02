// No credential goes into the app: releases are public, and anyone can unpack a published APK and read its config.
function configureApp(config, { env }) {
  return {
    ...config,
    extra: {
      ...config.extra,
      buildDate: env.ROIDLE_BUILD_DATE || new Date().toISOString().slice(0, 10),
      updateOwner: env.ROIDLE_UPDATE_OWNER || 'voanhduy1710',
      updateRepo: env.ROIDLE_UPDATE_REPO || 'ro-releases'
    }
  }
}

module.exports = ({ config }) => configureApp(config, { env: process.env })
module.exports.configureApp = configureApp
