/**
 * Devtools switches in the packaged exe. Chromium and Node read these from the command line on their own; anyone who
 * can start the exe could otherwise attach a debugger to the game and change it or its save while it runs. The fuses
 * turn Node's --inspect off; this covers Chromium's remote debugging and devtools switches. It does not hide the
 * update token: that sits in app.asar and can be read out of it, which is why the token reaches only the
 * releases-only repository (docs/owner-setup-checklist.md section 2).
 *
 * A packaged build honours none of them unless it was built with RO_IDLE_ALLOW_DEVTOOLS=1 (scripts/build.mjs puts
 * that into main.js as __RO_IDLE_ALLOW_DEVTOOLS__). An unpackaged run (`pnpm --filter @ro-idle/desktop start`) is
 * development and keeps them.
 */

/** Command-line switches that open the app to a debugger or to devtools. Lower case, without the leading dashes. */
export const DEVTOOLS_SWITCHES: readonly string[] = [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'remote-debugging-address',
  'remote-debugging-io-pipes',
  'remote-allow-origins',
  'auto-open-devtools-for-tabs',
  'inspect',
  'inspect-brk',
  'inspect-port',
  'inspect-publish-uid',
  'debug',
  'debug-brk',
  'js-flags',
  // Not devtools, but they turn off a protection the game relies on (TLS checks for the update feed and online save,
  // the sandbox, same-origin rules), point its traffic elsewhere, or log its TLS keys.
  'ignore-certificate-errors',
  'ignore-certificate-errors-spki-list',
  'allow-insecure-localhost',
  'proxy-server',
  'proxy-pac-url',
  'host-rules',
  'host-resolver-rules',
  'ssl-key-log-file',
  'disable-web-security',
  'no-sandbox',
  'disable-site-isolation-trials',
  'load-extension'
]

/**
 * The devtools switches present in `argv` (names only, each once, in DEVTOOLS_SWITCHES order). Every prefix Chromium
 * takes counts: `--` and `-` everywhere, and `/` on Windows (base/command_line.cc `kSwitchPrefixes`); names are
 * matched without case, as Chromium lower-cases them on Windows. Chromium stops reading switches after a bare `--`,
 * but this check reads on: a switch after it is refused too, which costs nothing.
 */
export function devtoolsSwitchesIn(argv: readonly string[]): string[] {
  const present = new Set<string>()
  for (const arg of argv) {
    const match = /^(?:--?|\/)([A-Za-z0-9_-]+)(=.*)?$/s.exec(arg.trim())
    if (match?.[1] !== undefined) present.add(match[1].toLowerCase().replaceAll('_', '-'))
  }
  return DEVTOOLS_SWITCHES.filter((name) => present.has(name))
}

/** Whether this run may use devtools: always in development, in a packaged build only when built to allow it. */
export function devtoolsAllowed(input: { isPackaged: boolean; builtWithDevtools: boolean }): boolean {
  return !input.isPackaged || input.builtWithDevtools
}

export type DevtoolsDecision = { kind: 'allow' } | { kind: 'refuse'; switches: string[] }

/**
 * What to do with this start. A packaged build without the build flag refuses to run when a devtools switch was
 * passed: Chromium may already have opened the debugging port by the time app code runs, so removing the switch is
 * not enough; exiting at once closes it. Without such a switch, or when devtools are allowed, it runs.
 */
export function devtoolsDecision(input: { isPackaged: boolean; builtWithDevtools: boolean; argv: readonly string[] }): DevtoolsDecision {
  if (devtoolsAllowed(input)) return { kind: 'allow' }
  const switches = devtoolsSwitchesIn(input.argv)
  return switches.length === 0 ? { kind: 'allow' } : { kind: 'refuse', switches }
}
