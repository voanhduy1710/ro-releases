const fs = require('node:fs')

/**
 * The release bundle reads every game asset (8,000+ files) at once to hash and copy it, which runs past Windows'
 * open-file limit (EMFILE). Let only `limit` fs.promises.readFile calls run at a time. Safe to call more than once.
 */
function limitReadFile(limit = 64) {
  if (fs.promises.readFile.limited) return
  const original = fs.promises.readFile
  let active = 0
  const waiting = []
  const limited = async (...args) => {
    if (active >= limit) await new Promise((resolve) => waiting.push(resolve))
    else active++
    try { return await original.apply(fs.promises, args) } finally {
      const next = waiting.shift()
      // Hand the slot straight to a waiter; a newly arriving read cannot steal it.
      if (next) next()
      else active--
    }
  }
  limited.limited = true
  fs.promises.readFile = limited
}
module.exports = { limitReadFile }
