// Launches the built shell in --smoke mode with a throw-away user-data folder and checks what it reports.
// Needs `node scripts/build.mjs` first (`pnpm --filter @ro-idle/desktop smoke` does both).
//
//   node scripts/smoke.mjs                       the throw-away page in dev/hello (strict: every check must pass)
//   node scripts/smoke.mjs --web-dist=<folder>   any web export, e.g. ../mobile/dist (waits for #root to render)
//   --out=<folder>                               where the user-data folder, smoke-result.json and smoke.png go
//                                                (default: a new folder under the system temp folder)
//   --no-second-instance                         skip the "start it twice" check
//
// Exit code 0 when every required check passed, 1 otherwise. Electron never outlives this script.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const electronExe = createRequire(import.meta.url)('electron')
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const hello = !arg('web-dist')
const webDist = path.resolve(arg('web-dist') ?? path.join(root, 'dev/hello'))
const out = path.resolve(arg('out') ?? path.join(os.tmpdir(), `ro-idle-smoke-${Date.now()}`))
const userData = path.join(out, 'user-data')
const second = !process.argv.includes('--no-second-instance')
mkdirSync(userData, { recursive: true })
// A rerun into the same --out folder also checks that the window came back where it was left.
const stateFile = path.join(userData, 'window-state.json')
const savedState = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null

if (!existsSync(path.join(root, 'dist/main.js')) || !existsSync(path.join(root, 'dist/preload.js'))) {
  console.error('dist/main.js or dist/preload.js missing: run node scripts/build.mjs first')
  process.exit(1)
}
if (!existsSync(path.join(webDist, 'index.html'))) {
  console.error(`no index.html in ${webDist}`)
  process.exit(1)
}

const smokeFlags = hello
  ? ['--smoke-wait=#ok', '--smoke-wasm=tiny.wasm']
  : ['--smoke-wait=#root', '--smoke-wasm=canvaskit.wasm', '--smoke-timeout-ms=300000']

// Nothing may outlive the script: kill whatever is still running when it exits or is interrupted.
const children = new Set()
const killAll = () => {
  for (const c of children) c.kill()
}
process.on('exit', killAll)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    killAll()
    process.exit(130)
  })
}

function launch(extra, label) {
  const started = Date.now()
  const child = spawn(electronExe, ['.', `--web-dist=${webDist}`, `--user-data-dir=${userData}`, ...extra], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' }
  })
  let log = ''
  const onData = (d) => {
    log += d
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)
  const done = new Promise((resolve) => {
    child.on('exit', (code) => resolve({ code, ms: Date.now() - started, log }))
    child.on('error', (error) => {
      log += `\nspawn error: ${error}`
      resolve({ code: -1, ms: Date.now() - started, log })
    })
  })
  children.add(child)
  void done.then(() => children.delete(child))
  // Safety net: nothing may outlive the script.
  const kill = setTimeout(() => {
    console.error(`${label} still running after 6 minutes, killing it`)
    child.kill()
  }, 360_000)
  void done.then(() => clearTimeout(kill))
  return { child, done, logSoFar: () => log }
}

const first = launch(['--smoke', ...smokeFlags, ...(second ? ['--smoke-hold-ms=6000'] : [])], 'first instance')
let secondResult = null
if (second) {
  // Wait until the first window has run its checks (main logs this line), then start a second copy.
  while (!first.logSoFar().includes('[ro-idle] smoke checks done')) {
    const exited = await Promise.race([first.done, new Promise((r) => setTimeout(() => r(null), 200))])
    if (exited) break
  }
  secondResult = await launch([], 'second instance').done
}
const firstResult = await first.done

const resultFile = path.join(userData, 'smoke-result.json')
const r = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, 'utf8')) : {}
const page = r.page ?? {}
const win = r.window ?? {}
const bridgeKeys = ['appVersion', 'notify', 'onBeforeQuit', 'save', 'update']

const checks = [
  ['first instance exited by itself with code 0', firstResult.code === 0, `code ${firstResult.code}`],
  ['smoke-result.json written', existsSync(resultFile), resultFile],
  ['no load error, no preload error', !r.loadError && !r.preloadError && !r.failedLoads, r.loadError ?? r.preloadError ?? ''],
  ['page rendered (wait selector has children)', r.rendered === true, `${r.options?.waitFor} after ${r.renderedAfterMs} ms`],
  ['page loaded over app://game/', String(page.href ?? '').startsWith('app://game/'), page.href],
  ['window.roidle present with the typed keys', JSON.stringify(page.bridgeKeys) === JSON.stringify(bridgeKeys), JSON.stringify(page.bridgeKeys)],
  ['wasm served as application/wasm and valid', page.wasmContentType === 'application/wasm' && page.wasmValid === true, `${page.wasmContentType}, ${page.wasmBytes} bytes`],
  ['missing file answers 404', page.missingFileStatus === 404, String(page.missingFileStatus)],
  ['save write/read/remove round trip through IPC', page.saveRoundTrip === true && page.saveRemoved === true, page.saveError ?? ''],
  ['bad save name refused', page.badNameRefused === true, ''],
  ['window content is portrait 9:16 (as restoreWindowState checks it)', win.portrait === true && !!win.content && Math.abs(win.content.width * 16 - win.content.height * 9) <= 16, JSON.stringify(win.content)],
  ['saved window-state.json is 9:16 (so it can be restored)', (() => {
    const s = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null
    return !!s && Math.abs(s.width * 16 - s.height * 9) <= 16
  })(), existsSync(stateFile) ? readFileSync(stateFile, 'utf8') : 'missing'],
  ...(savedState
    ? [['window restored to the remembered place', !!win.outer && win.outer.x === savedState.x && win.outer.y === savedState.y && win.content.width === savedState.width && win.content.height === savedState.height, `saved ${JSON.stringify(savedState)}, now outer ${JSON.stringify(win.outer)} content ${JSON.stringify(win.content)}`]]
    : []),
  ['appVersion is set', typeof page.appVersion === 'string' && page.appVersion.length > 0, page.appVersion],
  ['no menu bar, title RO Idle', win.menuBar === false && win.title === 'RO Idle', `${win.menuBar} / ${win.title}`],
  ['quit flow finished within 3 s', typeof r.quitMs === 'number' && r.quitMs < 3000, `${r.quitMs} ms`],
  ['screenshot captured', !!r.screenshot && existsSync(r.screenshot), r.screenshot],
  ['not timed out', !r.timedOut, ''],
  ...(hello
    ? [
        ['page flush handler ran before exit', r.flushHandlerCalled === true, ''],
        ['no console errors', r.consoleErrors === 0, `${r.consoleErrors}`]
      ]
    : []),
  ...(secondResult
    ? [
        ['second instance exited by itself (code 0) quickly', secondResult.code === 0 && secondResult.ms < 10_000, `code ${secondResult.code} in ${secondResult.ms} ms`],
        ['second instance logged the refused lock', secondResult.log.includes('single-instance lock refused'), ''],
        ['first instance saw it and focused its window', !!r.secondInstance, JSON.stringify(r.secondInstance)]
      ]
    : [])
]

let failed = 0
for (const [name, ok, detail] of checks) {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}
if (!hello) {
  console.log(`info  console errors: ${r.consoleErrors}; flush handler ran: ${r.flushHandlerCalled}`)
  for (const l of (r.console ?? []).filter((l) => l.level === 'error').slice(0, 20)) console.log(`      ${l.message} @ ${l.source}`)
  console.log(`info  page text: ${JSON.stringify(String(page.text ?? '').slice(0, 300))}`)
}
console.log(`result: ${resultFile}`)
console.log(`first instance exit: ${firstResult.ms} ms after launch`)
if (failed) {
  console.log(`--- first instance log (last 2000 chars) ---\n${firstResult.log.slice(-2000)}`)
  console.log(`${failed} check(s) failed`)
}
process.exit(failed ? 1 : 0)
