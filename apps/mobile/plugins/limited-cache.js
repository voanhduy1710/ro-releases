/** Keep Metro's manifest-wide cache fan-out below Windows' open-file limit without discarding the cache. */
function limitCache(store, limit = 32) {
  let active = 0
  const waiting = []
  const acquire = () => {
    if (active < limit) { active++; return Promise.resolve() }
    return new Promise((resolve) => waiting.push(resolve))
  }
  const release = () => {
    const next = waiting.shift()
    // Hand the reserved slot straight to a waiter; a newly arriving read cannot steal it.
    if (next) next()
    else active--
  }
  const call = async (fn) => {
    await acquire()
    try { return await fn() } finally { release() }
  }
  return {
    get: (key) => call(() => store.get(key)),
    set: (key, value) => call(() => store.set(key, value)),
    clear: () => store.clear()
  }
}
module.exports = { limitCache }
