/** A start and finish line survive failures and can be compared across release logs. */
export function timed(label, action, log = console.log, now = Date.now) {
  const start = now()
  log(`[timing] ${label} start=${new Date(start).toISOString()}`)
  let status = 'failed'
  try { const result = action(); status = 'ok'; return result }
  finally { log(`[timing] ${label} duration=${((now() - start) / 1000).toFixed(3)}s status=${status}`) }
}
