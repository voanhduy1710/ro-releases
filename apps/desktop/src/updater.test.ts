import { describe, expect, it } from 'vitest'
import type { DesktopUpdateState } from './bridge-types.ts'
import { createUpdater, NOT_PACKAGED_MESSAGE, UPDATE_CHECK_EVERY_MS, type AutoUpdaterLike } from './updater.ts'

/** electron-updater's autoUpdater, in memory: the test decides what each call does. */
function fakeAutoUpdater() {
  const listeners = new Map<string, ((...args: never[]) => void)[]>()
  const calls: string[] = []
  const fake = {
    requestHeaders: null as Record<string, string> | null,
    autoDownload: true,
    autoInstallOnAppQuit: true,
    feed: null as Record<string, unknown> | null,
    onCheck: async (): Promise<unknown> => null,
    onDownload: async (): Promise<unknown> => null,
    setFeedURL(options: Record<string, unknown>) {
      calls.push('setFeedURL')
      fake.feed = options
    },
    checkForUpdates() {
      calls.push('checkForUpdates')
      return fake.onCheck()
    },
    downloadUpdate() {
      calls.push('downloadUpdate')
      return fake.onDownload()
    },
    quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean) {
      calls.push(`quitAndInstall(${isSilent},${isForceRunAfter})`)
    },
    on(event: string, listener: (...args: never[]) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
      return fake
    },
    emit(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) (listener as (...a: unknown[]) => void)(...args)
    },
    calls
  }
  return fake
}

function rig(options: { token?: string; isPackaged?: boolean } = {}) {
  const auto = fakeAutoUpdater()
  const sent: DesktopUpdateState[] = []
  const order: string[] = []
  const intervals: { ms: number; callback: () => void }[] = []
  let made = 0
  const updater = createUpdater({
    autoUpdater: () => {
      made++
      return auto as unknown as AutoUpdaterLike
    },
    token: options.token ?? 'github_pat_test',
    isPackaged: options.isPackaged ?? true,
    feed: { owner: 'voanhduy1710', repo: 'ro-releases' },
    flush: async () => {
      order.push('flush')
    },
    send: (state) => void sent.push(state),
    setInterval: (callback, ms) => void intervals.push({ ms, callback }),
    log: () => undefined
  })
  auto.calls.push = ((...items: string[]) => {
    order.push(...items)
    return Array.prototype.push.apply(auto.calls, items)
  }) as typeof auto.calls.push
  return { auto, updater, sent, order, intervals, made: () => made }
}

describe('updater (electron-updater, stage 7 Task 3)', () => {
  it('uses the public GitHub feed with an optional token and never downloads by itself', async () => {
    const { auto, updater } = rig()
    await updater.check()
    expect(auto.autoDownload).toBe(false)
    expect(auto.feed).toEqual({ provider: 'github', owner: 'voanhduy1710', repo: 'ro-releases', private: false })
    expect(auto.requestHeaders).toEqual({ Authorization: 'Bearer github_pat_test' })
  })

  it('update-available → available with the version and notes', async () => {
    const { auto, updater, sent } = rig()
    auto.onCheck = async () => auto.emit('update-available', { version: '1.2.0', releaseNotes: [{ note: 'New maps' }, { note: 'Fixes' }] })
    expect(await updater.check()).toEqual({ kind: 'available', version: '1.2.0', notes: 'New maps\n\nFixes' })
    expect(sent.at(-1)).toEqual({ kind: 'available', version: '1.2.0', notes: 'New maps\n\nFixes' })
  })

  it('update-not-available → current; download-progress → downloading', async () => {
    const { auto, updater, sent } = rig()
    auto.onCheck = async () => auto.emit('update-not-available', {})
    expect(await updater.check()).toEqual({ kind: 'current' })
    auto.emit('download-progress', { percent: 42.5 })
    expect(sent.at(-1)).toEqual({ kind: 'downloading', percent: 42.5 })
  })

  it('an error → failed with a message, and nothing is thrown', async () => {
    const { auto, updater, sent } = rig()
    auto.onCheck = async () => {
      auto.emit('error', new Error('HttpError: 404\nlong body'))
      throw new Error('HttpError: 404\nlong body')
    }
    await expect(updater.check()).resolves.toEqual({ kind: 'failed', message: 'HttpError: 404' })
    expect(sent.at(-1)).toEqual({ kind: 'failed', message: 'HttpError: 404' })
    auto.onCheck = async () => null
    expect(await updater.check()).toEqual({ kind: 'failed', message: 'no answer from the update server' })
  })

  it('install() downloads, then flushes the save, then quitAndInstall', async () => {
    const { auto, updater, order } = rig()
    auto.onCheck = async () => auto.emit('update-available', { version: '1.2.0', releaseNotes: '' })
    auto.onDownload = async () => {
      auto.emit('download-progress', { percent: 100 })
      auto.emit('update-downloaded', { version: '1.2.0' })
    }
    await updater.check()
    await updater.install()
    expect(order.filter((step) => step !== 'setFeedURL' && step !== 'checkForUpdates')).toEqual(['downloadUpdate', 'flush', 'quitAndInstall(true,true)'])
  })

  it('a failed download rejects install() with a message and never quits', async () => {
    const { auto, updater, order } = rig()
    auto.onCheck = async () => auto.emit('update-available', { version: '1.2.0' })
    auto.onDownload = async () => {
      throw new Error('net::ERR_INTERNET_DISCONNECTED')
    }
    await updater.check()
    await expect(updater.install()).rejects.toThrow('net::ERR_INTERNET_DISCONNECTED')
    expect(updater.state()).toEqual({ kind: 'failed', message: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(order).not.toContain('flush')
    expect(order.some((step) => step.startsWith('quitAndInstall'))).toBe(false)
  })

  it('checks every 6 hours once started', () => {
    const { updater, intervals } = rig()
    updater.start()
    updater.start()
    expect(intervals.map((interval) => interval.ms)).toEqual([UPDATE_CHECK_EVERY_MS])
  })

  it('checks the public feed without a token and starts periodic checks', async () => {
    const { updater, intervals, auto, made } = rig({ token: '' })
    auto.onCheck = async () => auto.emit('update-not-available', {})
    expect(updater.state()).toEqual({ kind: 'idle' })
    updater.start()
    expect(await updater.check()).toEqual({ kind: 'current' })
    expect(auto.feed).toEqual({ provider: 'github', owner: 'voanhduy1710', repo: 'ro-releases', private: false })
    expect(made()).toBe(1)
    expect(auto.requestHeaders).toBeNull()
    expect(intervals).toHaveLength(1)
  })

  it('not packaged (development): says so and touches nothing', async () => {
    const { updater, made } = rig({ isPackaged: false })
    expect(await updater.check()).toEqual({ kind: 'failed', message: NOT_PACKAGED_MESSAGE })
    expect(made()).toBe(0)
  })
})
