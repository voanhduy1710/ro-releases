// Proves the packaged exe does not honour devtools switches (src/devtools-guard.ts). Run after `pnpm desktop:build`:
//   pnpm --filter @ro-idle/desktop check:devtools [-- --exe=<path to RO Idle.exe>] [--expect=allowed]
// For each switch below it starts the exe with a throw-away --user-data-dir, polls the debugging port the whole
// time, and needs: the process exits by itself with code 3 within 15 s, and the port never answers. Then it starts
// the exe once with no switch and needs it to keep running (so the refusal is about the switch), and closes it.
// The plain start runs in the real %APPDATA%\RO Idle (a packaged build ignores --user-data-dir) for 8 s and is then killed;
// saves are written atomically, so that is safe. Close the game first, or the single-instance lock makes that start exit at once.
// --expect=allowed checks a build made with RO_IDLE_ALLOW_DEVTOOLS=1 instead: the port must answer.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const exe = path.resolve(arg('exe') ?? path.join(root, 'release/win-unpacked/RO Idle.exe'))
const expectAllowed = arg('expect') === 'allowed'
if (!existsSync(exe)) {
  console.error(`FAIL no exe at ${exe} (run pnpm desktop:build first)`)
  process.exit(1)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}
async function portAnswers(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(300) })
    return response.ok
  } catch {
    return false
  }
}

/** Starts the exe; resolves with { code, answered } when it exits or after `limitMs` (then it is killed). */
async function run(extraArgs, port, limitMs) {
  const userData = mkdtempSync(path.join(os.tmpdir(), 'ro-idle-devtools-check-'))
  const child = spawn(exe, [`--user-data-dir=${userData}`, ...extraArgs], { stdio: 'ignore' })
  let code = null
  const exited = new Promise((resolve) => child.on('exit', (c) => resolve((code = c ?? -1))))
  let answered = false
  const started = Date.now()
  while (code === null && Date.now() - started < limitMs) {
    if (port !== null && (await portAnswers(port))) answered = true
    await sleep(100)
  }
  const stillRunning = code === null
  if (stillRunning) {
    child.kill()
    await exited
  }
  await sleep(500)
  rmSync(userData, { recursive: true, force: true })
  return { code: stillRunning ? null : code, answered, ms: Date.now() - started }
}

let failed = 0
const report = (ok, line) => {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${line}`)
}

if (expectAllowed) {
  const port = await freePort()
  const result = await run([`--remote-debugging-port=${port}`], port, 20_000)
  report(result.answered, `devtools build: --remote-debugging-port=${port} answers (code ${result.code})`)
} else {
  for (const make of [(p) => `--remote-debugging-port=${p}`, (p) => `-remote-debugging-port=${p}`, (p) => `/remote-debugging-port=${p}`, (p) => `/REMOTE-DEBUGGING-PORT=${p}`, () => '--remote-debugging-pipe', () => '/remote-debugging-pipe', () => '--inspect=9229', () => '--auto-open-devtools-for-tabs', () => '--ignore-certificate-errors', () => '/proxy-server=127.0.0.1:9', () => '--no-sandbox', () => '--disable-web-security']) {
    const port = await freePort()
    const flag = make(port)
    const result = await run([flag], flag.includes(String(port)) ? port : null, 15_000)
    report(result.code === 3, `${flag}: exe refused to start (exit code ${result.code}, after ${result.ms} ms)`)
    if (flag.includes(String(port))) report(!result.answered, `${flag}: debugging port ${port} never answered`)
  }
  const plain = await run([], null, 8_000)
  report(plain.code === null, `no devtools switch: exe keeps running (${plain.code === null ? 'closed by the check after 8 s' : `exited with ${plain.code}`})`)
}
console.log(failed === 0 ? 'devtools check: all PASS' : `devtools check: ${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
