const { readFileSync } = require('node:fs')
const path = require('node:path')

function configureApp(config, { readToken, env }) {
  const token = readToken().trim()
  return {
    ...config,
    extra: {
      ...config.extra,
      updateOwner: env.ROIDLE_UPDATE_OWNER || 'voanhduy1710',
      updateRepo: env.ROIDLE_UPDATE_REPO || 'ro-releases',
      // Optional credentials stay out of web exports; public updates need no token.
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
