import { createNewGame, type Command } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { bridgeFileName, storageFor } from '../save/device-storage.web.ts'
import { createLocalSave } from '../save/local-save.ts'
import { createSaveStatus } from '../save/save-status.ts'
import { createGameStore } from '../store/game-store.ts'
import { createFakeBridge } from './fake-bridge.ts'
import { detectHost } from './host.ts'
import { addQuitFlush, createQuitFlush, isQuitting } from './quit-flush.ts'

describe('detectHost', () => {
  it('no document: android; a document with the bridge: electron; a document alone: browser', () => {
    const { bridge } = createFakeBridge()
    expect(detectHost({}).kind).toBe('android')
    const electron = detectHost({ document: {}, roidle: bridge })
    expect(electron.kind).toBe('electron')
    expect(electron.bridge).toBe(bridge)
    expect(detectHost({ document: {} })).toEqual({ kind: 'browser', bridge: null })
    expect(detectHost({ document: {}, roidle: { appVersion: '1' } }).kind).toBe('browser')
  })
})

describe('save storage on the exe', () => {
  it('names the shell refuses are written in its alphabet, one to one', () => {
    expect(bridgeFileName('current')).toBe('current')
    expect(bridgeFileName('set-aside')).toBe('set-aside')
    expect(bridgeFileName('current.tmp')).toBe('current--2etmp')
    expect(bridgeFileName('update-preferences')).toMatch(/^[a-z0-9-]+$/)
  })

  it('saveNow writes the save through bridge.save.write("current", …), and the next start reads it back', async () => {
    const fake = createFakeBridge()
    const storage = storageFor({ kind: 'electron', bridge: fake.bridge })
    const data = getGameData()
    let owes = false
    const make = (clock: number) => {
      const store = createGameStore(data, 1)
      return {
        store,
        save: createLocalSave({
          storage,
          appVersion: '0.1.0',
          nowMs: () => clock,
          game: {
            getState: () => store.getState().state,
            replaceState: (state) => store.getState().replaceState(state),
            isCatchingUp: () => owes
          },
          owe: () => undefined,
          status: createSaveStatus(),
          setTimer: () => 0,
          clearTimer: () => undefined,
          log: () => undefined
        })
      }
    }
    const first = make(1_000_000)
    await first.save.loadOnStart()
    const create: Command = { kind: 'createCharacter', name: 'Aya', gender: 'Male', hair: { style: 1, color: 1 } }
    expect(first.store.getState().dispatch(create)).toBeNull()
    expect(await first.save.saveNow()).toMatchObject({ kind: 'saved' })
    expect(fake.calls.filter((call) => call.kind === 'write').map((call) => call.name)).toContain('current')
    expect(fake.files.get('current')).toBeTypeOf('string')
    expect([...fake.files.keys()].every((name) => /^[a-z0-9-]+$/.test(name))).toBe(true)

    // The second save moves the first on to `previous` with the shell's one-step rename.
    first.store.getState().skip(1_000)
    expect(await first.save.saveNow()).toMatchObject({ kind: 'saved' })
    expect(fake.calls.filter((call) => call.kind === 'rename').map((call) => call.name)).toContain('current>previous')
    expect(fake.calls.some((call) => call.kind === 'remove' && call.name === 'current')).toBe(false)

    // The PC slept while the exe was minimised (the loop owes that time): the quit flush must not stamp the
    // stale game with "now", so the save on disk stays the one before, and the next start makes the sleep up.
    const onDisk = fake.files.get('current')
    owes = true
    first.store.getState().skip(1_000)
    fake.bridge.onBeforeQuit(createQuitFlush(() => first.save.saveNow()))
    await fake.quit()
    expect(fake.files.get('current')).toBe(onDisk)
    owes = false
    const firstState = first.store.getState().state

    const second = make(1_060_000)
    const loaded = await second.save.loadOnStart()
    expect(loaded?.state).not.toEqual(firstState)
    expect(loaded?.state.clockMs).toBe(firstState.clockMs - 1_000)
    expect(loaded?.state).not.toEqual(createNewGame(1))
  })
})

describe('the flush before the exe quits', () => {
  it('saves locally first, then runs the added steps in order; a failing step stops nothing', async () => {
    const order: string[] = []
    const fake = createFakeBridge()
    const steps: (() => Promise<unknown>)[] = [
      async () => void order.push('upload'),
      async () => {
        throw new Error('offline')
      },
      async () => void order.push('last')
    ]
    fake.bridge.onBeforeQuit(createQuitFlush(async () => void order.push('save'), steps))
    await expect(fake.quit()).resolves.toBeUndefined()
    expect(order).toEqual(['save', 'upload', 'last'])
    expect(isQuitting()).toBe(true)
  })

  it('addQuitFlush adds a step to the shared list and its return value takes it out', async () => {
    const order: string[] = []
    const flush = createQuitFlush(async () => void order.push('save'))
    const remove = addQuitFlush(async () => void order.push('upload'))
    await flush()
    remove()
    await flush()
    expect(order).toEqual(['save', 'upload', 'save'])
  })
})
