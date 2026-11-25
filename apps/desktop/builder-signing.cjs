'use strict'

/**
 * Review M2: with a code-signing certificate (CSC_LINK) and its subject name in ROIDLE_WIN_PUBLISHER, the publisher
 * name goes into the exe's app-update.yml and electron-updater refuses a downloaded installer that is not signed by
 * that publisher (on top of the sha512 from latest.yml, which comes from the same release). Without a certificate
 * the field stays out: an unsigned build could otherwise never update. docs/owner-setup-checklist.md section 5.
 */
function signing(env) {
  const publisher = (env.ROIDLE_WIN_PUBLISHER || '').trim()
  if (!env.CSC_LINK || publisher === '') return {}
  return { signtoolOptions: { publisherName: [publisher] } }
}

module.exports = { signing }
