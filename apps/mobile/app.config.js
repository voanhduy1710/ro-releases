const { readFileSync } = require('node:fs')
const path = require('node:path')

function configureApp(config, { readToken, env }) {
  const token = readToken().trim()
  if (env.ROIDLE_REQUIRE_RELEASE === 'true' && env.ROIDLE_ALLOW_NO_UPDATE_TOKEN !== 'true' && !token) throw new Error('Release build requires secrets/update-token.txt with a read-only release token (or ROIDLE_ALLOW_NO_UPDATE_TOKEN=true for a build that cannot self-update)')
  return {
    ...config,
    extra: {
      ...config.extra,
      updateOwner: env.ROIDLE_UPDATE_OWNER || 'voanhduy1710',
      updateRepo: env.ROIDLE_UPDATE_REPO || 'ro-idle-releases',
      // Web exports have no APK installer and must not expose the private repository's token.
      updateToken: env.ROIDLE_WEB_BUILD === 'true' ? '' : token
    }
  }
}

module.exports = ({ config }) => configureApp(config, {
  env: process.env,
  readToken: () => {
    try { return readFileSync(path.join(__dirname, '../../secrets/update-token.txt'), 'utf8') }
    catch (error) { if (error.code === 'ENOENT') return ''; throw new Error('Could not read updater token file') }
  }
})
module.exports.configureApp = configureApp
