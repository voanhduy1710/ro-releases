import { describe, expect, it } from 'vitest'
import { DEVTOOLS_SWITCHES, devtoolsAllowed, devtoolsDecision, devtoolsSwitchesIn } from './devtools-guard.ts'

const exe = 'C:/Users/x/AppData/Local/Programs/ro-idle/RO Idle.exe'

describe('devtoolsSwitchesIn', () => {
  it('finds remote debugging and inspect switches in any spelling Chromium accepts', () => {
    expect(devtoolsSwitchesIn([exe, '--remote-debugging-port=9222'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '-remote-debugging-port=9222'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '--REMOTE-DEBUGGING-PORT=0'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '--remote-debugging-pipe', '--inspect=9229', '--auto-open-devtools-for-tabs'])).toEqual([
      'remote-debugging-pipe',
      'auto-open-devtools-for-tabs',
      'inspect'
    ])
  })

  it('finds the Windows / prefix and other spellings Chromium accepts (review H2)', () => {
    expect(devtoolsSwitchesIn([exe, '/remote-debugging-port=9222'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '/Remote-Debugging-Pipe'])).toEqual(['remote-debugging-pipe'])
    expect(devtoolsSwitchesIn([exe, ' --remote-debugging-port=9222'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '--remote-debugging-port=a\nb'])).toEqual(['remote-debugging-port'])
    expect(devtoolsSwitchesIn([exe, '--', '--inspect'])).toEqual(['inspect'])
  })

  it('refuses switches that turn off TLS checks, the sandbox or same-origin rules (review L4)', () => {
    expect(
      devtoolsSwitchesIn([exe, '--ignore-certificate-errors', '/proxy-server=127.0.0.1:8080', '--disable-web-security', '--no-sandbox', '--ssl-key-log-file=k.txt'])
    ).toEqual(['ignore-certificate-errors', 'proxy-server', 'ssl-key-log-file', 'disable-web-security', 'no-sandbox'])
  })

  it('ignores ordinary arguments and look-alikes', () => {
    expect(devtoolsSwitchesIn([exe])).toEqual([])
    expect(devtoolsSwitchesIn([exe, '--allow-file-access', 'remote-debugging-port=9222', '--remote-debugging-portx=1', 'C:/--inspect', '//inspect', '/'])).toEqual([])
  })

  it('covers every switch that opens a debugger', () => {
    for (const name of ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'js-flags']) expect(DEVTOOLS_SWITCHES).toContain(name)
  })
})

describe('devtoolsDecision', () => {
  it('a packaged build without the build flag refuses a start with a devtools switch', () => {
    expect(devtoolsDecision({ isPackaged: true, builtWithDevtools: false, argv: [exe, '--remote-debugging-port=9333'] })).toEqual({
      kind: 'refuse',
      switches: ['remote-debugging-port']
    })
  })

  it('a packaged build starts normally without such a switch, with devtools off', () => {
    expect(devtoolsDecision({ isPackaged: true, builtWithDevtools: false, argv: [exe] })).toEqual({ kind: 'allow' })
    expect(devtoolsAllowed({ isPackaged: true, builtWithDevtools: false })).toBe(false)
  })

  it('a build made with RO_IDLE_ALLOW_DEVTOOLS=1, and any unpackaged run, keep devtools', () => {
    expect(devtoolsDecision({ isPackaged: true, builtWithDevtools: true, argv: [exe, '--remote-debugging-port=9333'] })).toEqual({ kind: 'allow' })
    expect(devtoolsDecision({ isPackaged: false, builtWithDevtools: false, argv: [exe, '--remote-debugging-port=9333'] })).toEqual({ kind: 'allow' })
    expect(devtoolsAllowed({ isPackaged: true, builtWithDevtools: true })).toBe(true)
    expect(devtoolsAllowed({ isPackaged: false, builtWithDevtools: false })).toBe(true)
  })
})
