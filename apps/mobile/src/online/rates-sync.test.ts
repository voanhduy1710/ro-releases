import { describe, expect, it } from 'vitest'
import type { Command, Settings } from '@ro-idle/game-core'
import { createFakeOnlineServer } from './fake-backend.ts'
import { createRatesSync, ratesCommand, usableRates } from './rates-sync.ts'

const plain: Settings = { expRate: 100, dropRate: 100, debug: false }
const served = { expRate: 300, dropRate: 200, updatedAt: '2026-12-01T09:00:00.5+00:00' }

describe('ratesCommand (pure)', () => {
  it('takes the server rates with their time, and only when something differs', () => {
    expect(ratesCommand(plain, served)).toEqual({ kind: 'setRates', expRate: 300, dropRate: 200, from: served.updatedAt })
    expect(ratesCommand({ ...plain, expRate: 300, dropRate: 200, ratesFrom: served.updatedAt }, served)).toBeNull()
    // Same numbers, newer row: the time is taken so the screen shows it.
    expect(ratesCommand({ ...plain, expRate: 300, dropRate: 200, ratesFrom: 'older' }, served)).toEqual({ kind: 'setRates', expRate: 300, dropRate: 200, from: served.updatedAt })
  })

  it('keeps the last server rates when none came now', () => {
    expect(ratesCommand({ ...plain, expRate: 500, dropRate: 500, ratesFrom: 'x' }, null)).toBeNull()
  })

  it('puts a game that never got server rates back to 100/100 (rates picked in an older build do not stay)', () => {
    expect(ratesCommand({ ...plain, expRate: 5000, dropRate: 300 }, null)).toEqual({ kind: 'setRates', expRate: 100, dropRate: 100 })
    expect(ratesCommand(plain, null)).toBeNull()
  })

  it('ignores a row the game cannot use', () => {
    expect(usableRates({ ...served, expRate: 0 })).toBeNull()
    expect(usableRates({ ...served, dropRate: 100_001 })).toBeNull()
    expect(usableRates({ ...served, expRate: 1.5 })).toBeNull()
    expect(usableRates({ ...served, updatedAt: '' })).toBeNull()
    expect(ratesCommand({ ...plain, expRate: 400, ratesFrom: 'x' }, { ...served, expRate: -5 })).toBeNull()
  })
})

function harness(options: { backend?: boolean } = {}) {
  const server = createFakeOnlineServer()
  let settings: Settings = { ...plain }
  let held = false
  const applied: Command[] = []
  const sync = createRatesSync({
    backend: options.backend === false ? null : server.client(),
    getSettings: () => settings,
    held: () => held,
    apply(command) {
      applied.push(command)
      settings = { expRate: command.expRate, dropRate: command.dropRate, debug: false, ...(command.from !== undefined && { ratesFrom: command.from }) }
    },
    nowMs: () => 1_000,
    log: () => {}
  })
  return {
    server,
    sync,
    applied,
    get settings() {
      return settings
    },
    set settings(next: Settings) {
      settings = next
    },
    hold(value: boolean) {
      held = value
    }
  }
}

describe('createRatesSync against the fake server', () => {
  it('reads the owner rates without signing in and applies them', async () => {
    const h = harness()
    h.server.nowMs = Date.UTC(2026, 11, 1, 9)
    h.server.setRates(200, 150)
    await h.sync.refresh()
    expect(h.server.requests).toEqual(['getRates'])
    expect(h.settings).toEqual({ expRate: 200, dropRate: 150, debug: false, ratesFrom: '2026-12-01T09:00:00.000Z' })
    expect(h.sync.status.getState()).toEqual({ readAtMs: 1_000, problem: null })
  })

  it('waits while the game is held (time away is made up with the save rates), then applies', async () => {
    const h = harness()
    h.server.setRates(400, 100)
    h.hold(true)
    await h.sync.refresh()
    expect(h.applied).toEqual([])
    expect(h.settings.expRate).toBe(100)
    h.hold(false)
    h.sync.applyPending()
    expect(h.settings.expRate).toBe(400)
  })

  it('re-applies after something replaced the game (an online load with other rates)', async () => {
    const h = harness()
    h.server.setRates(400, 100)
    await h.sync.refresh()
    h.settings = { expRate: 900, dropRate: 900, debug: false, ratesFrom: 'from the other device' }
    h.sync.applyPending()
    expect(h.settings).toMatchObject({ expRate: 400, dropRate: 100 })
  })

  it('offline: keeps the last server rates and says why', async () => {
    const h = harness()
    h.settings = { expRate: 300, dropRate: 300, debug: false, ratesFrom: '2026-11-30T00:00:00Z' }
    h.server.failNext('offline')
    await h.sync.refresh()
    expect(h.applied).toEqual([])
    expect(h.sync.status.getState().problem).toBe('no network')
  })

  it('never got any (no project in this build): 100/100', async () => {
    const h = harness({ backend: false })
    h.settings = { expRate: 5000, dropRate: 5000, debug: false }
    await h.sync.refresh()
    expect(h.settings).toEqual({ expRate: 100, dropRate: 100, debug: false })
  })

  it('a missing row changes nothing it already has', async () => {
    const h = harness()
    h.server.rates = null
    h.settings = { expRate: 300, dropRate: 300, debug: false, ratesFrom: 'x' }
    await h.sync.refresh()
    expect(h.applied).toEqual([])
    expect(h.sync.status.getState().problem).toBe('the server has no usable rates')
  })
})
