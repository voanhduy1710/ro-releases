import path from 'node:path'

export type SmokeOptions = {
  /** CSS selector that must exist and have at least one child before the checks run. */
  waitFor: string
  /** Path under app://game/ of a .wasm file that is fetched to check its content type. */
  wasm: string
  /** Keep the window open this long after the checks (lets a second instance be started against it). */
  holdMs: number
  /** Give up and exit with code 2 after this long. */
  timeoutMs: number
}

export type CliOptions = {
  /** Folder served as app://game/, or null for the default (packaged resources/dist, or apps/mobile/dist). */
  webDist: string | null
  /** Replaces app.getPath('userData'); must be applied before the single-instance lock is taken. */
  userDataDir: string | null
  smoke: SmokeOptions | null
}

export const defaultSmoke: SmokeOptions = { waitFor: '#root', wasm: 'canvaskit.wasm', holdMs: 0, timeoutMs: 180_000 }

function flag(argv: readonly string[], name: string): string | null {
  const prefix = `--${name}=`
  let found: string | null = null
  for (const a of argv) {
    if (a === `--${name}`) found = ''
    else if (a.startsWith(prefix)) found = a.slice(prefix.length)
  }
  return found
}

function nonNegativeInt(value: string | null, fallback: number, what: string): number {
  if (value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) throw new Error(`invalid --${what}: ${value}`)
  return n
}

export const defaultOptions: CliOptions = { webDist: null, userDataDir: null, smoke: null }

/**
 * The one switch for development flags: a packaged build ignores argv and env completely (they are not even parsed,
 * so a malformed flag cannot throw), because --web-dist would serve any folder as the trusted app://game origin.
 */
export function resolveOptions(input: {
  isPackaged: boolean
  argv: readonly string[]
  env: Record<string, string | undefined>
  cwd: string
}): CliOptions {
  if (input.isPackaged) return { ...defaultOptions }
  return parseCliOptions(input.argv, input.env, input.cwd)
}

/**
 * Flags (all optional): --web-dist=<dir> (or env RO_IDLE_WEB_DIST), --user-data-dir=<dir>,
 * --smoke, --smoke-wait=<selector>, --smoke-wasm=<path>, --smoke-hold-ms=<n>, --smoke-timeout-ms=<n>.
 * Relative paths resolve against `cwd`.
 */
export function parseCliOptions(argv: readonly string[], env: Record<string, string | undefined>, cwd: string): CliOptions {
  const dist = flag(argv, 'web-dist') || env.RO_IDLE_WEB_DIST || null
  const userData = flag(argv, 'user-data-dir') || null
  const smokeOn = flag(argv, 'smoke') !== null
  const wasm = flag(argv, 'smoke-wasm') || defaultSmoke.wasm
  if (wasm.startsWith('/') || wasm.includes('..') || wasm.includes(':')) throw new Error(`invalid --smoke-wasm: ${wasm}`)
  return {
    webDist: dist ? path.resolve(cwd, dist) : null,
    userDataDir: userData ? path.resolve(cwd, userData) : null,
    smoke: smokeOn
      ? {
          waitFor: flag(argv, 'smoke-wait') || defaultSmoke.waitFor,
          wasm,
          holdMs: nonNegativeInt(flag(argv, 'smoke-hold-ms'), defaultSmoke.holdMs, 'smoke-hold-ms'),
          timeoutMs: nonNegativeInt(flag(argv, 'smoke-timeout-ms'), defaultSmoke.timeoutMs, 'smoke-timeout-ms')
        }
      : null
  }
}
