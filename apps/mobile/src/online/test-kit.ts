import { CURRENT_SAVE_VERSION, serializeSave, type Command } from '@ro-idle/game-core'
import { expect } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { createFakeStorage, type FakeStorage } from '../save/fake-storage.ts'
import { createLocalSave } from '../save/local-save.ts'
import { createSaveStatus } from '../save/save-status.ts'
import { createGameStore } from '../store/game-store.ts'
import { createFakeOnlineServer, type FakeOnlineServer } from './fake-backend.ts'
import { createMemorySessionStore, type SessionStore } from './session-store.ts'
import { createOnlineSave, createOnlineStatus, type LookResult } from './online-save.ts'

/** For tests only: devices of one account and the server they share. */

export const data = getGameData()
export const EMAIL = 'owner@example.com'
/** The user id the fake server gives the account. */
export const ACCOUNT = `user-${EMAIL}`
export const newCharacter = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

/**
 * One device: its own storage, game store, local save and online save, signed in to `server`, with a character
 * who has played a little. `appSaveVersion` is the save version the app writes (the real one unless a test says).
 */
export async function device(server: FakeOnlineServer, name: string, options: { appSaveVersion?: number; signedIn?: boolean; memory?: SessionStore; fake?: FakeStorage; looked?: (result: LookResult) => void } = {}) {
  const fake = options.fake ?? createFakeStorage()
  const store = createGameStore(data, 1)
  const saveStatus = createSaveStatus()
  let wallMs = Date.UTC(2026, 10, 20, 12, 0)
  let held: string | null = null
  /** Timers the online save set and did not clear; `fireTimer` runs the one there is. */
  const timers = new Map<number, { callback: () => void; ms: number }>()
  let lastTimer = 0
  const owed: number[] = []
  const caughtUp: number[] = []
  const local = createLocalSave({
    storage: fake.storage,
    appVersion: '1.0.0',
    nowMs: () => wallMs,
    game: {
      getState: () => store.getState().state,
      replaceState: (state) => store.getState().replaceState(state),
      isCatchingUp: () => false
    },
    owe: (gapMs) => void owed.push(gapMs),
    status: saveStatus,
    setTimer: () => 0,
    clearTimer: () => {},
    log: () => {}
  })
  await local.loadOnStart()
  if (Object.keys(store.getState().state.characters).length === 0) {
    expect(store.getState().dispatch(newCharacter(name === 'phone' ? 'Ann' : 'Bob'))).toBeNull()
  }
  const backend = server.client(options.signedIn === false ? {} : { signedInAs: EMAIL })
  const online = createOnlineSave({
    backend,
    local,
    getState: () => store.getState().state,
    heldBy: () => held,
    setTimer: (callback, ms) => {
      timers.set(++lastTimer, { callback, ms })
      return lastTimer
    },
    clearTimer: (handle) => void timers.delete(handle as number),
    catchUp: (gapMs) => void caughtUp.push(gapMs),
    appSaveVersion: options.appSaveVersion ?? CURRENT_SAVE_VERSION,
    appVersion: '1.0.0',
    device: name,
    nowMs: () => wallMs,
    status: createOnlineStatus(true),
    memory: options.memory ?? createMemorySessionStore(),
    ...(options.looked !== undefined && { looked: options.looked }),
    log: () => {}
  })
  await online.init()
  return {
    fake,
    store,
    local,
    online,
    backend,
    caughtUp,
    state: () => store.getState().state,
    /** Plays some game time: the device's game changes. */
    play: (ms = 5_000) => store.getState().skip(ms),
    /** The online revision this device's game descends from, for the account signed in. */
    base: () => local.onlineLink()?.baseRevision ?? null,
    setBase: (revision: number, account = ACCOUNT) => local.setOnlineLink({ account, baseRevision: revision, unanswered: null }),
    hold: (why: string | null) => void (held = why),
    /** How long each waiting timer was set for. */
    timers: () => [...timers.values()].map((timer) => timer.ms),
    /** The one waiting timer runs out; resolves when what it started is done. */
    async fireTimer() {
      const [[id, timer]] = [...timers] as [[number, { callback: () => void; ms: number }]]
      timers.delete(id)
      timer.callback()
      for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
    },
    setWallClock: (ms: number) => void (wallMs = ms),
    status: () => online.status.getState()
  }
}

/** The server with an online save at `revision`, holding a real game. */
export function serverAt(revision: number, options: { saveVersion?: number; updatedAtMs?: number; save?: string } = {}) {
  const server = createFakeOnlineServer()
  const game = createGameStore(data, 1)
  game.getState().dispatch(newCharacter('Cid'))
  server.put(EMAIL, {
    save: options.save ?? serializeSave(game.getState().state),
    saveVersion: options.saveVersion ?? CURRENT_SAVE_VERSION,
    revision,
    updatedAtMs: options.updatedAtMs ?? server.nowMs - 60_000
  })
  return server
}
