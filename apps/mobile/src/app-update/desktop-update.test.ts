import { describe, expect, it } from 'vitest'
import { createFakeBridge } from '../platform/fake-bridge.ts'
import { createDesktopUpdates } from './desktop-update.ts'

function rig(withBridge = true) {
  const fake = createFakeBridge()
  let stored: string | null = null
  const updates = createDesktopUpdates({
    bridge: withBridge ? fake.bridge : null,
    read: async () => stored,
    write: async (text) => void (stored = text),
    nowMs: () => 42
  })
  return { fake, updates, stored: () => stored }
}

describe('the web build’s update checker (fed by the exe’s updater)', () => {
  it('maps the shell’s states to the popup’s snapshot', async () => {
    const { fake, updates } = rig()
    fake.setCheckResult({ kind: 'current' })
    await updates.checkNow()
    expect(updates.getSnapshot()).toMatchObject({ outcome: 'current', offered: false, lastCheckedAt: 42 })

    fake.setCheckResult({ kind: 'available', version: '1.2.0', notes: 'New maps' })
    await updates.checkNow()
    expect(updates.getSnapshot()).toMatchObject({ outcome: 'available', offered: true, update: { version: '1.2.0', notes: 'New maps', sizeBytes: 0 } })

    // An open offer survives a new check and a failure; the failure is shown.
    fake.sendState({ kind: 'checking' })
    expect(updates.getSnapshot()).toMatchObject({ offered: true, update: { version: '1.2.0' } })
    fake.sendState({ kind: 'failed', message: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(updates.getSnapshot()).toMatchObject({ offered: true, update: { version: '1.2.0' }, message: 'Update failed: net::ERR_INTERNET_DISCONNECTED' })
  })

  it('with no offer, a failure is a failed check', async () => {
    const { fake, updates } = rig()
    fake.setCheckResult({ kind: 'failed', message: 'no update token in this build' })
    await updates.checkNow()
    expect(updates.getSnapshot()).toMatchObject({ outcome: 'failed', offered: false, update: null, message: 'Update check failed: no update token in this build' })
  })

  it('install after a failure checks again first, and gives up with the reason when nothing is there', async () => {
    const { fake, updates } = rig()
    fake.setCheckResult({ kind: 'available', version: '1.2.0', notes: '' })
    await updates.start()
    fake.sendState({ kind: 'failed', message: 'download cut off' })
    await updates.install(() => undefined)
    expect(fake.installs()).toBe(1)
    fake.sendState({ kind: 'failed', message: 'again' })
    fake.setCheckResult({ kind: 'failed', message: 'offline' })
    await expect(updates.install(() => undefined)).rejects.toThrow('offline')
    expect(fake.installs()).toBe(1)
  })

  it('a dismissed version is not offered again, and that is remembered', async () => {
    const { fake, updates, stored } = rig()
    fake.setCheckResult({ kind: 'available', version: '1.2.0', notes: '' })
    await updates.start()
    await updates.dismiss('1.2.0')
    expect(updates.getSnapshot().offered).toBe(false)
    expect(stored()).toContain('1.2.0')
    await updates.checkNow()
    expect(updates.getSnapshot().offered).toBe(false)
    fake.sendState({ kind: 'available', version: '1.3.0', notes: '' })
    expect(updates.getSnapshot().offered).toBe(true)
  })

  it('install asks the shell, and its download progress reaches the popup', async () => {
    const { fake, updates } = rig()
    fake.setCheckResult({ kind: 'available', version: '1.2.0', notes: '' })
    await updates.start()
    const seen: number[] = []
    fake.bridge.update.install = async () => {
      fake.sendState({ kind: 'downloading', percent: 50 })
      fake.sendState({ kind: 'ready', version: '1.2.0' })
    }
    await updates.install((fraction) => void seen.push(fraction))
    expect(seen).toEqual([0.5, 1])
  })

  it('a plain browser checks nothing and cannot install', async () => {
    const { updates } = rig(false)
    expect(updates.canInstall).toBe(false)
    await updates.checkNow()
    expect(updates.getSnapshot()).toMatchObject({ outcome: 'idle', message: 'Updates come with the Android app and the Windows exe.' })
    await expect(updates.install(() => undefined)).rejects.toThrow()
  })
})
