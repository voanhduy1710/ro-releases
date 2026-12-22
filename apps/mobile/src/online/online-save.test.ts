import { CURRENT_SAVE_VERSION, serializeSave, type Command } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { readEnvelope } from '../save/envelope.ts'
import { createFakeStorage, type FakeStorage } from '../save/fake-storage.ts'
import { createLocalSave } from '../save/local-save.ts'
import { SAVE_FILES } from '../save/save-file.ts'
import { createSaveStatus } from '../save/save-status.ts'
import { createGameStore } from '../store/game-store.ts'
import { createFakeOnlineServer, type FakeOnlineServer } from './fake-backend.ts'
import { UPDATE_FIRST } from './online-messages.ts'
import { createOnlineSave, createOnlineStatus, onlineState } from './online-save.ts'

const data = getGameData()
const EMAIL = 'owner@example.com'
/** The user id the fake server gives the account. */
const ACCOUNT = `user-${EMAIL}`
const newCharacter = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

/**
 * One device: its own storage, game store, local save and online save, signed in to `server`, with a character
 * who has played a little. `appSaveVersion` is the save version the app writes (the real one unless a test says).
 */
async function device(server: FakeOnlineServer, name: string, options: { appSaveVersion?: number; signedIn?: boolean; fake?: FakeStorage } = {}) {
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
function serverAt(revision: number, options: { saveVersion?: number; updatedAtMs?: number; save?: string } = {}) {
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

describe('Review Focus 1: the same account open on two devices', () => {
  it('hard reset keeps the signed-in session and online save, including after an automatic upload attempt', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    a.play()
    const before = a.state()
    const row = structuredClone(server.rows.get(EMAIL))
    const session = a.status().signedIn
    expect(await a.online.hardResetLocal()).toEqual({ ok: true })
    expect(a.state().characters).toEqual({})
    expect(a.status().signedIn).toEqual(session)
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(await a.local.backupText()).toBe(serializeSave(before))
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'confirmOverwrite' })
    expect(server.rows.get(EMAIL)).toEqual(row)
    // The detached ancestry persists to the next app run too.
    const restarted = await device(server, 'phone', { fake: a.fake })
    await restarted.online.autoUpload()
    expect(server.rows.get(EMAIL)).toEqual(row)
  })
  it('neither overwrites the other silently; the second to upload is paused until the player chooses', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    const b = await device(server, 'exe')
    await a.setBase(3)
    await b.setBase(3)
    a.play()
    b.play()

    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 4 })
    expect(a.base()).toBe(4)

    const bBefore = b.state()
    await b.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta).toMatchObject({ revision: 4, device: 'phone' })
    expect(b.status().autoPaused).toMatch(/^Automatic online save is paused: the online save was changed on phone, /)
    expect(b.state()).toBe(bBefore)
    expect(b.base()).toBe(3)

    // Paused: the next automatic upload does not even try.
    const requests = server.requests.length
    await b.online.autoUpload()
    expect(server.requests.length).toBe(requests)

    // B chooses to replace: first the warning, then the upload over the revision it was shown.
    const asked = await b.online.uploadNow()
    expect(asked).toMatchObject({ kind: 'confirmOverwrite', remote: { revision: 4, device: 'phone' } })
    expect(await b.online.uploadNow({ overwriteRevision: 4 })).toEqual({ kind: 'uploaded', revision: 5 })
    expect(b.status().autoPaused).toBeNull()
    expect(server.rows.get(EMAIL)!.meta).toMatchObject({ revision: 5, device: 'exe' })

    // A, on its next automatic upload, is paused in turn.
    a.play()
    await a.online.autoUpload()
    expect(a.status().autoPaused).toMatch(/changed on exe/)
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(5)
  })

  it('a Replace agreed for revision 4 is asked again when revision 5 arrived meanwhile', async () => {
    const server = serverAt(4)
    const b = await device(server, 'exe')
    server.put(EMAIL, { save: server.rows.get(EMAIL)!.save, saveVersion: CURRENT_SAVE_VERSION, revision: 5, updatedAtMs: server.nowMs })
    expect(await b.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'confirmOverwrite', remote: { revision: 5 } })
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(5)
  })
})

describe('Review Focus 2: the network drops during an upload or a download', () => {
  it('an upload whose request fails leaves baseRevision unchanged; the next one succeeds', async () => {
    const server = serverAt(2)
    const a = await device(server, 'phone')
    await a.setBase(2)
    a.play()
    server.failNext('offline')
    await a.online.autoUpload()
    expect(a.base()).toBe(2)
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(2)
    expect(a.status().statusLine).toMatch(/^Last online save none yet — \d\d:\d\d failed: no network$/)
    expect(a.status().autoPaused).toBeNull()

    await a.online.autoUpload()
    expect(a.base()).toBe(3)
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(a.state()))
  })

  it('an upload the server kept but whose answer was lost is recognised as ours, not as a conflict', async () => {
    const server = serverAt(2)
    const a = await device(server, 'phone')
    await a.setBase(2)
    a.play()
    server.dropNextResponse()
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
    expect(a.base()).toBe(2)

    a.play()
    await a.online.autoUpload()
    expect(a.status().autoPaused).toBeNull()
    expect(a.base()).toBe(4)
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(a.state()))
  })

  it('a download that fails after ragnarok_get_save() but before the local write leaves the old local state', async () => {
    const server = serverAt(7)
    const a = await device(server, 'phone')
    const before = a.state()
    const current = a.fake.files.get(SAVE_FILES.current)
    a.fake.setFaults((call) => (call.kind === 'write' ? 'refuse' : null))
    const result = await a.online.downloadNow()
    expect(result.kind).toBe('failed')
    expect(a.state()).toBe(before)
    expect(a.fake.files.get(SAVE_FILES.current)).toBe(current)
    expect(a.base()).toBeNull()
    expect(a.caughtUp).toEqual([])

    a.fake.setFaults(() => null)
    expect(await a.online.downloadNow()).toMatchObject({ kind: 'loaded' })
    expect(a.base()).toBe(7)
  })

  it('a download whose text does not parse is refused with the local state untouched', async () => {
    const server = serverAt(7, { save: 'this is not a save' })
    const a = await device(server, 'phone')
    const before = a.state()
    const files = new Map(a.fake.files)
    const result = await a.online.downloadNow()
    expect(result).toEqual({ kind: 'failed', message: 'The online save could not be read, so nothing was changed.' })
    expect(a.state()).toBe(before)
    expect(a.fake.files).toEqual(files)
    expect(a.base()).toBeNull()
  })

  it('a download keeps the replaced game as before-online-load and writes the revision into the save file', async () => {
    const server = serverAt(7)
    const a = await device(server, 'phone')
    a.play()
    const replacedText = serializeSave(a.state())
    expect(await a.online.downloadNow()).toMatchObject({ kind: 'loaded' })
    const backup = readEnvelope(a.fake.files.get(SAVE_FILES.beforeOnlineLoad)!)
    expect(backup).toMatchObject({ envelope: { save: replacedText } })
    const current = readEnvelope(a.fake.files.get(SAVE_FILES.current)!)
    expect(current).toMatchObject({ envelope: { save: server.rows.get(EMAIL)!.save, online: { account: ACCOUNT, baseRevision: 7, unanswered: null } } })

    // The next start of the app reads the revision back from the file.
    const again = await device(server, 'phone', { fake: a.fake })
    expect(again.base()).toBe(7)
    expect(again.status().offer).toBeNull()
  })
})

describe('Review Focus 4: the online save was made by a newer app version', () => {
  it('remote saveVersion 9 with app version 8: no download, no upload, "update this app first"', async () => {
    const server = serverAt(3, { saveVersion: 9 })
    const a = await device(server, 'phone', { appSaveVersion: 8 })
    expect(a.status().statusLine).toBe(UPDATE_FIRST)
    expect(UPDATE_FIRST).toContain('update this app first')
    const before = a.state()
    const row = structuredClone(server.rows.get(EMAIL))

    expect(await a.online.downloadNow()).toEqual({ kind: 'failed', message: UPDATE_FIRST })
    expect(a.state()).toBe(before)

    await a.setBase(3)
    expect(await a.online.uploadNow()).toEqual({ kind: 'failed', message: UPDATE_FIRST })
    expect(await a.online.uploadNow({ overwriteRevision: 3 })).toEqual({ kind: 'failed', message: UPDATE_FIRST })
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(a.state()).toBe(before)
  })
})

describe('Review Focus 5: wrong password, signed-out session, paused project', () => {
  it('each gives its own message, the game keeps running and the local save is untouched', async () => {
    const server = serverAt(1)
    const a = await device(server, 'phone', { signedIn: false })
    const messages: string[] = []

    const wrong = await a.online.signIn(EMAIL, 'not the password')
    expect(wrong).toEqual({ ok: false, message: 'Wrong email or password.' })
    messages.push(wrong.ok ? '' : wrong.message)
    expect(a.status().signedIn).toBeNull()

    expect(await a.online.signIn(EMAIL, 'right password')).toEqual({ ok: true })
    expect(a.status().signedIn).toEqual({ email: EMAIL, userId: ACCOUNT })

    server.expireSessions()
    const expired = await a.online.uploadNow()
    expect(expired.kind).toBe('failed')
    messages.push(expired.kind === 'failed' ? expired.message : '')
    expect(a.status().signedIn).toBeNull()
    expect(messages[1]).toContain('signed out')

    await a.online.signIn(EMAIL, 'right password')
    server.paused = true
    const paused = await a.online.uploadNow()
    messages.push(paused.kind === 'failed' ? paused.message : '')
    expect(messages[2]).toContain('paused')
    const pausedLoad = await a.online.downloadNow()
    expect(pausedLoad.kind === 'failed' && pausedLoad.message).toContain('paused')

    expect(new Set(messages).size).toBe(3)
    // The save file still holds the same game (it is rewritten only to keep the fingerprint of the upload sent).
    const kept = readEnvelope(a.fake.files.get(SAVE_FILES.current)!)
    expect('envelope' in kept && kept.envelope.save).toBe(serializeSave(a.state()))
    // Play goes on.
    const clock = a.state().clockMs
    a.play(1_000)
    expect(a.state().clockMs).toBe(clock + 1_000)
  })

  it('signing in on a paused project says so', async () => {
    const server = serverAt(1)
    server.paused = true
    const a = await device(server, 'phone', { signedIn: false })
    const result = await a.online.signIn(EMAIL, 'right password')
    expect(result.ok === false && result.message).toContain('paused')
  })
})

describe('time away after a download', () => {
  it('downloadNow with server_now − updated_at = 3,600,000 catches up 3,600,000 whatever the device clock says', async () => {
    const server = createFakeOnlineServer()
    const game = createGameStore(data, 1)
    game.getState().dispatch(newCharacter('Cid'))
    server.put(EMAIL, { save: serializeSave(game.getState().state), saveVersion: CURRENT_SAVE_VERSION, revision: 2, updatedAtMs: server.nowMs - 3_600_000 })
    for (const wrongClock of [Date.UTC(2001, 0, 1), Date.UTC(2040, 0, 1)]) {
      const a = await device(server, 'phone')
      a.setWallClock(wrongClock)
      expect(await a.online.downloadNow()).toEqual({ kind: 'loaded', gapMs: 3_600_000 })
      expect(a.caughtUp).toEqual([3_600_000])
    }
  })
})

describe('the offer at the start', () => {
  it('offers a newer online save; keeping this one uploads nothing and the next Save online warns first', async () => {
    const server = serverAt(4)
    const a = await device(server, 'phone')
    expect(a.status().offer).toMatchObject({ remote: { revision: 4, device: 'exe' }, local: { characters: 1 } })
    const requests = server.requests.length
    a.online.dismissOffer()
    expect(a.status().offer).toBeNull()
    expect(server.requests.length).toBe(requests)
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'confirmOverwrite', remote: { revision: 4 } })
  })

  it('says nothing when the online save is the one this device descends from, and uploads over it', async () => {
    const server = serverAt(4)
    const fake = createFakeStorage()
    const first = await device(server, 'phone', { fake })
    await first.setBase(4)
    const again = await device(server, 'phone', { fake })
    expect(again.status().offer).toBeNull()
    expect(await again.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 5 })
  })

  it('the first upload of a never-synced device to an empty account creates revision 1', async () => {
    const server = createFakeOnlineServer()
    const a = await device(server, 'phone')
    expect(a.status().offer).toBeNull()
    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 1 })
    expect(a.status().remote).toMatchObject({ revision: 1, device: 'phone' })
  })
})

describe('a build without online save', () => {
  it('calls nothing and says it is not set up', async () => {
    const store = createGameStore(data, 1)
    const online = createOnlineSave({
      backend: null,
      local: { onlineLink: () => null, setOnlineLink: async () => undefined, replaceWithOnline: async () => ({ ok: true }) },
      getState: () => store.getState().state,
      heldBy: () => null,
      setTimer: () => 0,
      clearTimer: () => {},
      catchUp: () => {},
      appSaveVersion: CURRENT_SAVE_VERSION,
      appVersion: '1.0.0',
      device: 'phone',
      nowMs: () => 0,
      status: createOnlineStatus(false),
      log: () => {}
    })
    await online.init()
    await online.autoUpload()
    expect(await online.uploadNow()).toEqual({ kind: 'failed', message: 'Online save is not set up in this build.' })
    expect(await online.signIn('a', 'b')).toEqual({ ok: false, message: 'Online save is not set up in this build.' })
    expect(online.status.getState().configured).toBe(false)
  })
})

describe('the online link: account, imports, restarts', () => {
  it('a revision remembered for another account does not count: the upload asks first (M1)', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    a.online.dismissOffer()
    await a.setBase(3, 'user-someone-else@example.com')
    expect(a.base()).toBe(3)
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'confirmOverwrite', remote: { revision: 3 } })
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
  })

  it('an online save deleted and made again never reuses a revision, so a stale one cannot match (M1)', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    const b = await device(server, 'exe')
    await a.setBase(3)
    server.rows.delete(EMAIL)
    // B starts the online save afresh: the revision goes on from the shared counter instead of 1.
    expect(await b.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 4 })
    await a.online.autoUpload()
    expect(a.status().autoPaused).toMatch(/changed on exe/)
    expect(server.rows.get(EMAIL)!.meta.device).toBe('exe')
  })

  it('after an import the next automatic upload is paused instead of replacing the online save (M3)', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    const other = createGameStore(data, 1)
    other.getState().dispatch(newCharacter('Imp'))
    expect(await a.local.importSaveText(serializeSave(other.getState().state))).toEqual({ ok: true })
    expect(a.local.onlineLink()).toBeNull()
    await a.online.autoUpload()
    expect(a.status().autoPaused).not.toBeNull()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)

    // Undo the import: the game brought back is written with no link either.
    expect(await a.local.undoImport()).toEqual({ ok: true })
    expect(a.local.onlineLink()).toBeNull()
  })

  it('an upload whose answer was lost is still recognised after a restart (L12)', async () => {
    const server = serverAt(2)
    const fake = createFakeStorage()
    const a = await device(server, 'phone', { fake })
    await a.setBase(2)
    a.play()
    server.dropNextResponse()
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
    expect(a.local.onlineLink()).toMatchObject({ baseRevision: 2, unanswered: expect.any(String) })

    const again = await device(server, 'phone', { fake })
    again.online.dismissOffer()
    again.play()
    await again.online.autoUpload()
    expect(again.status().autoPaused).toBeNull()
    expect(again.base()).toBe(4)
    expect(again.local.onlineLink()!.unanswered).toBeNull()
  })

  it('the exe killed while its upload waits: the next start offers nothing and automatic upload goes on (review M3)', async () => {
    const server = serverAt(2)
    const fake = createFakeStorage()
    const a = await device(server, 'exe', { fake })
    await a.setBase(2)
    a.play()
    server.hangNextResponse()
    void a.online.autoUpload()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)

    // Restart on the same files: the online save is this device's own upload, not a newer one from elsewhere.
    const again = await device(server, 'exe', { fake })
    expect(again.status().offer).toBeNull()
    expect(again.base()).toBe(3)
    expect(again.local.onlineLink()!.unanswered).toBeNull()
    again.play()
    await again.online.autoUpload()
    expect(again.status().autoPaused).toBeNull()
    expect(again.base()).toBe(4)
  })

  it('a 5xx that came after the server committed is not a conflict at the next start (review M3)', async () => {
    const server = serverAt(2)
    const fake = createFakeStorage()
    const a = await device(server, 'exe', { fake })
    await a.setBase(2)
    a.play()
    server.dropNextResponse('other')
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
    expect(a.base()).toBe(2)

    const again = await device(server, 'exe', { fake })
    expect(again.status().offer).toBeNull()
    expect(again.base()).toBe(3)
  })

  it('an upload sent after a lost answer that itself commits is still recognised (review M3)', async () => {
    const server = serverAt(2)
    const fake = createFakeStorage()
    const a = await device(server, 'phone', { fake })
    await a.setBase(2)
    a.play()
    // The first upload never arrives (refused before the server), the second commits and its answer is lost.
    server.failNext('offline')
    await a.online.autoUpload()
    a.play()
    server.dropNextResponse()
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)

    const again = await device(server, 'phone', { fake })
    expect(again.status().offer).toBeNull()
    expect(again.base()).toBe(3)
  })

  it('a stored link that fails to write after a good upload still gives no conflict at the next start (review L6)', async () => {
    const server = serverAt(2)
    const fake = createFakeStorage()
    const a = await device(server, 'phone', { fake })
    await a.setBase(2)
    a.play()
    let writes = 0
    // Let the write before the upload through, refuse every write after it (the one after the answer).
    fake.setFaults((call) => (call.kind === 'write' && ++writes > 1 ? 'refuse' : null))
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
    fake.setFaults(() => null)

    const again = await device(server, 'phone', { fake })
    expect(again.status().offer).toBeNull()
    expect(again.base()).toBe(3)
  })

  it('a download stamps the local save with the gap still to make up, and uploads wait while it is owed (L4)', async () => {
    const server = createFakeOnlineServer()
    const game = createGameStore(data, 1)
    game.getState().dispatch(newCharacter('Cid'))
    server.put(EMAIL, { save: serializeSave(game.getState().state), saveVersion: CURRENT_SAVE_VERSION, revision: 2, updatedAtMs: server.nowMs - 3_600_000 })
    const a = await device(server, 'phone')
    const wall = Date.UTC(2026, 10, 20, 15, 0)
    a.setWallClock(wall)
    expect(await a.online.downloadNow()).toMatchObject({ kind: 'loaded', gapMs: 3_600_000 })
    expect(readEnvelope(a.fake.files.get(SAVE_FILES.current)!)).toMatchObject({ envelope: { savedAtWallMs: wall - 3_600_000 } })
  })
})

describe('accounts made in the app, and the state line (owner 2026-12-01)', () => {
  it('signed out -> sign up -> the new account gets the game of this device at once -> synced', async () => {
    const server = createFakeOnlineServer()
    const a = await device(server, 'phone', { signedIn: false })
    expect(onlineState(a.status())).toEqual({ kind: 'signedOut' })
    const states: string[] = []
    const stop = a.online.status.subscribe((now) => states.push(onlineState(now).kind))
    expect(await a.online.signUp(' new@example.com ', 'secret1')).toEqual({ ok: true })
    stop()
    expect(states[0]).toBe('working')
    expect(a.status().signedIn).toEqual({ email: 'new@example.com', userId: 'user-new@example.com' })
    expect(server.rows.get('new@example.com')!.save).toBe(serializeSave(a.state()))
    expect(onlineState(a.status())).toMatchObject({ kind: 'synced' })
    expect(a.status().statusLine).toMatch(/^Saved online at \d\d:\d\d\.$/)
  })

  it('a sign-up refused in plain words changes nothing', async () => {
    const server = createFakeOnlineServer()
    const a = await device(server, 'phone', { signedIn: false })
    expect(await a.online.signUp(EMAIL, 'secret1')).toEqual({ ok: false, message: 'An account with this email already exists. Sign in instead.' })
    expect(await a.online.signUp('x@example.com', '123')).toEqual({ ok: false, message: 'The password is too weak: use at least 6 characters.' })
    server.signUps = 'closed'
    expect(await a.online.signUp('y@example.com', 'secret1')).toMatchObject({ ok: false, message: expect.stringContaining('switched off') })
    expect(onlineState(a.status())).toEqual({ kind: 'signedOut' })
    expect(server.rows.size).toBe(0)
  })

  it('a project asking for email confirmation: account made, still signed out, nothing uploaded', async () => {
    const server = createFakeOnlineServer()
    server.signUps = 'confirmEmail'
    const a = await device(server, 'phone', { signedIn: false })
    expect(await a.online.signUp('z@example.com', 'secret1')).toEqual({ ok: true, confirmEmail: true })
    expect(a.status().signedIn).toBeNull()
    expect(server.rows.size).toBe(0)
  })

  it('signing up never replaces an online save that already exists for that account', async () => {
    const server = serverAt(7)
    // The fake keys rows by email: a row for the new account's email made elsewhere (e.g. after a deleted user).
    server.rows.set('w@example.com', server.rows.get(EMAIL)!)
    const a = await device(server, 'phone', { signedIn: false })
    await a.online.signUp('w@example.com', 'secret1')
    expect(server.rows.get('w@example.com')!.meta.revision).toBe(7)
    expect(onlineState(a.status())).toMatchObject({ kind: 'conflict', remote: { revision: 7 } })
    expect(a.status().offer).not.toBeNull()
  })

  it('sign in with an online save from another device: conflict until the player chooses; each choice ends it', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone', { signedIn: false })
    await a.online.signIn(EMAIL, 'right password')
    expect(onlineState(a.status())).toMatchObject({ kind: 'conflict', remote: { revision: 3, device: 'exe' } })
    // Automatic upload does not overwrite it.
    a.play()
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)
    expect(onlineState(a.status()).kind).toBe('conflict')
    // "Keep this device's": the explicit replace.
    expect(await a.online.uploadNow({ overwriteRevision: 3 })).toEqual({ kind: 'uploaded', revision: 4 })
    expect(onlineState(a.status())).toMatchObject({ kind: 'synced' })

    // The other way: "Keep online".
    const b = await device(server, 'exe', { signedIn: false })
    await b.online.signIn(EMAIL, 'right password')
    expect(onlineState(b.status()).kind).toBe('conflict')
    expect(await b.online.downloadNow()).toMatchObject({ kind: 'loaded' })
    expect(onlineState(b.status())).toMatchObject({ kind: 'synced' })
  })

  it('signing in where the device already descends from the online save: synced at once', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone', { signedIn: false })
    await a.setBase(3)
    await a.online.signIn(EMAIL, 'right password')
    expect(onlineState(a.status())).toMatchObject({ kind: 'synced' })
    await a.online.signOut()
    expect(onlineState(a.status())).toEqual({ kind: 'signedOut' })
    expect(a.status().conflict).toBeNull()
  })
})

describe('a game that would not load again is never uploaded (N1)', () => {
  /** A bug in the game left a number that is not one: the save text is whole, but no version of the app can load it. */
  const breakGame = (a: Awaited<ReturnType<typeof device>>): void => {
    const state = a.state()
    a.store.getState().replaceState({ ...state, account: { ...state.account, zeny: Number.NaN } })
  }
  const uploads = (server: FakeOnlineServer): number => server.requests.filter((name) => name === 'uploadSave').length

  it('automatic: nothing is sent, the online save stays, and automatic upload pauses and says why', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    const row = structuredClone(server.rows.get(EMAIL))
    breakGame(a)
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(uploads(server)).toBe(0)
    expect(a.status().autoPaused).toMatch(/^Automatic online save is paused\. The game on this device has a problem and would not load again/)
    expect(a.status().statusLine).toMatch(/failed: the game has a problem and would not load again$/)
    expect(a.status().signedIn).not.toBeNull()
    expect(a.base()).toBe(3)

    // Paused: later automatic uploads do not try.
    const requests = server.requests.length
    await a.online.autoUpload()
    expect(server.requests.length).toBe(requests)

    // What the message tells the player to do works: opened again, the last good game is back and uploads go on.
    const reopened = await device(server, 'phone', { fake: a.fake })
    reopened.play()
    await reopened.online.autoUpload()
    expect(reopened.status().autoPaused).toBeNull()
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(reopened.state()))
  })

  it('manual: refused in plain words with nothing sent; once the game is sound again, Save online works and ends the pause', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    const good = a.state()
    const row = structuredClone(server.rows.get(EMAIL))
    breakGame(a)
    const result = await a.online.uploadNow()
    expect(result).toMatchObject({ kind: 'failed', message: expect.stringMatching(/would not load again, so it was not saved online/) })
    expect(uploads(server)).toBe(0)
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(a.status().autoPaused).not.toBeNull()

    a.store.getState().replaceState(good)
    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 4 })
    expect(a.status().autoPaused).toBeNull()
  })

  it('overwrite: a Replace the player agreed to sends nothing either', async () => {
    const server = serverAt(4)
    const b = await device(server, 'exe')
    const row = structuredClone(server.rows.get(EMAIL))
    breakGame(b)
    expect(await b.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'failed' })
    expect(uploads(server)).toBe(0)
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(b.status().autoPaused).not.toBeNull()
  })

  it('a game that breaks between a refused try and the next one is not sent', async () => {
    const server = serverAt(2)
    const a = await device(server, 'phone')
    await a.setBase(2)
    a.play()
    // The answer is lost, so the next upload is refused once and tried again over this device's own revision.
    server.dropNextResponse()
    await a.online.autoUpload()
    a.play()
    const row = structuredClone(server.rows.get(EMAIL))
    const before = uploads(server)
    const setLink = a.local.setOnlineLink
    a.local.setOnlineLink = async (link) => {
      const result = await setLink(link)
      if (link?.baseRevision === 3) breakGame(a)
      return result
    }
    await a.online.autoUpload()
    expect(uploads(server)).toBe(before + 1)
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(a.status().autoPaused).toMatch(/would not load again/)
  })
})

describe('the limits of the online save server (N5)', () => {
  it('a save over the size limit: its own words, automatic upload pauses, a manual try stays possible', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    a.play()
    server.maxSaveBytes = 10
    await a.online.autoUpload()
    expect(a.status().autoPaused).toMatch(/^Automatic online save is paused\. The game is too large to be saved online/)
    expect(a.status().statusLine).toMatch(/failed: the game is too large$/)
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(3)

    const requests = server.requests.length
    await a.online.autoUpload()
    expect(server.requests.length).toBe(requests)

    const asked = await a.online.uploadNow()
    expect(asked).toMatchObject({ kind: 'failed', message: expect.stringMatching(/^The game is too large to be saved online/) })
    expect(server.requests.length).toBeGreaterThan(requests)
    expect(a.status().autoPaused).not.toBeNull()

    server.maxSaveBytes = 2_000_000
    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 4 })
    expect(a.status().autoPaused).toBeNull()
  })

  it('no room for another online save: a new account is told so and automatic upload pauses', async () => {
    const server = serverAt(3)
    server.maxSaves = 1
    const a = await device(server, 'phone', { signedIn: false })
    expect(await a.online.signUp('new@example.com', 'secret1')).toEqual({ ok: true })
    expect(server.rows.has('new@example.com')).toBe(false)
    expect(a.status().signedIn).toMatchObject({ email: 'new@example.com' })
    expect(a.status().autoPaused).toMatch(/^Automatic online save is paused\. The online save server has no room for another player/)
    expect(a.status().statusLine).toMatch(/failed: the server has no room for another player$/)

    const requests = server.requests.length
    await a.online.autoUpload()
    expect(server.requests.length).toBe(requests)

    server.maxSaves = 2
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'uploaded' })
    expect(a.status().autoPaused).toBeNull()
  })
})

describe('the pause between two uploads of one account', () => {
  const MINUTE = 60_000
  const uploads = (server: FakeOnlineServer): number => server.requests.filter((name) => name === 'uploadSave').length
  /** A device that uploaded a moment ago (server time stands still unless a test moves it) and has played on since. */
  async function justUploaded(options: { ageMs?: number } = {}) {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    server.minMsBetweenUploads = MINUTE
    a.play()
    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 4 })
    server.nowMs += options.ageMs ?? 10_000
    a.play()
    return { server, a }
  }

  it('hiding the app right after an upload: no error, no pause, one more try after the wait, and it goes up', async () => {
    const { server, a } = await justUploaded()
    const line = a.status().statusLine
    await a.online.autoUpload()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(4)
    expect(a.status()).toMatchObject({ autoPaused: null, conflict: null, statusLine: line })
    expect(line).toMatch(/^Saved online at/)
    // 50 s are left, and a second to be on the safe side.
    expect(a.timers()).toEqual([51_000])

    server.nowMs += 51_000
    a.play()
    await a.fireTimer()
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(a.state()))
    expect(a.base()).toBe(5)
    expect(a.timers()).toEqual([])
  })

  it('hidden, shown and hidden again while it waits: one timer, and no further request', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    const sent = server.requests.length
    await a.online.autoUpload()
    await a.online.autoUpload()
    expect(server.requests.length).toBe(sent)
    expect(a.timers().length).toBe(1)
  })

  it('the one more try is refused too: no loop, the next ordinary automatic upload does it', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    const sent = uploads(server)
    await a.fireTimer()
    expect(uploads(server)).toBe(sent + 1)
    expect(a.timers()).toEqual([])
    expect(a.status().autoPaused).toBeNull()
    server.nowMs += 20 * MINUTE
    await a.online.autoUpload()
    expect(a.base()).toBe(5)
  })

  it('Save online twice: a short plain message, not a failure; the newer game goes up by itself', async () => {
    const { server, a } = await justUploaded()
    expect(await a.online.uploadNow()).toEqual({ kind: 'tooSoon', message: 'The online save was made only a moment ago. Try again in a minute.' })
    expect(a.status().autoPaused).toBeNull()
    expect(a.status().statusLine).toMatch(/^Saved online at/)
    expect(onlineState(a.status()).kind).toBe('synced')
    expect(a.timers()).toEqual([51_000])
    server.nowMs += MINUTE
    // Pressed again in time: that upload does it, and the waiting try is called off.
    expect(await a.online.uploadNow()).toEqual({ kind: 'uploaded', revision: 5 })
    expect(a.timers()).toEqual([])
  })

  it('a pause the owner made longer is said in minutes', async () => {
    const { server, a } = await justUploaded()
    server.minMsBetweenUploads = 5 * MINUTE
    expect(await a.online.uploadNow()).toMatchObject({ message: 'The online save was made only a moment ago. Try again in 5 minutes.' })
  })

  it('the first upload after signing up is never refused; Save online right after it is only told to wait', async () => {
    const server = createFakeOnlineServer()
    server.minMsBetweenUploads = MINUTE
    const a = await device(server, 'phone', { signedIn: false })
    expect(await a.online.signUp('new@example.com', 'secret1')).toEqual({ ok: true })
    expect(server.rows.get('new@example.com')!.meta.revision).toBe(1)
    a.play()
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'tooSoon' })
    expect(a.status().autoPaused).toBeNull()
  })

  it('a lost reply whose upload had arrived: the next try knows it as its own, says no error, and sends the rest later', async () => {
    const server = serverAt(2)
    const a = await device(server, 'phone')
    await a.setBase(2)
    server.minMsBetweenUploads = MINUTE
    a.play()
    server.dropNextResponse()
    await a.online.autoUpload()
    expect(a.status().statusLine).toMatch(/failed: no network$/)
    server.nowMs += 5_000
    a.play()
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'tooSoon' })
    expect(a.base()).toBe(3)
    expect(a.status()).toMatchObject({ autoPaused: null, conflict: null })
    expect(a.status().statusLine).toMatch(/^Saved online at/)
    expect(onlineState(a.status()).kind).toBe('synced')
    server.nowMs += MINUTE
    await a.fireTimer()
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(a.state()))
  })

  it('Replace agreed over a save another device made a moment ago: told to wait, still asks, never replaced by itself', async () => {
    const server = serverAt(4, { updatedAtMs: createFakeOnlineServer().nowMs - 10_000 })
    server.minMsBetweenUploads = MINUTE
    const b = await device(server, 'exe')
    expect(b.status().conflict).not.toBeNull()
    const row = structuredClone(server.rows.get(EMAIL))
    expect(await b.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'tooSoon' })
    expect(server.rows.get(EMAIL)).toEqual(row)
    expect(b.status().conflict).not.toBeNull()
    expect(b.timers()).toEqual([])
    server.nowMs += MINUTE
    expect(await b.online.uploadNow({ overwriteRevision: 4 })).toEqual({ kind: 'uploaded', revision: 5 })
    expect(b.status().conflict).toBeNull()
  })

  it('the app closed before the one more try: the newer game is on the device and goes up at the next start', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    const newer = serializeSave(a.state())
    server.nowMs += 5_000

    const reopened = await device(server, 'phone', { fake: a.fake })
    expect(serializeSave(reopened.state())).toBe(newer)
    expect(reopened.status()).toMatchObject({ offer: null, conflict: null, autoPaused: null })
    // 15 s old now: 45 s are left, and a second.
    expect(reopened.timers()).toEqual([46_000])
    server.nowMs += 46_000
    // Time away is still being worked out: it waits, without a request.
    reopened.hold('Wait until time away has been worked out.')
    const sent = server.requests.length
    await reopened.fireTimer()
    expect(server.requests.length).toBe(sent)
    expect(reopened.timers().length).toBe(1)
    reopened.hold(null)
    await reopened.fireTimer()
    expect(server.rows.get(EMAIL)!.save).toBe(newer)
    expect(reopened.base()).toBe(5)
  })

  it('opened again hours later: the newer game goes up at once; a game already online asks for nothing', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    server.nowMs += 3_600_000
    const reopened = await device(server, 'phone', { fake: a.fake })
    expect(reopened.timers()).toEqual([1_000])
    await reopened.fireTimer()
    expect(reopened.base()).toBe(5)
    const again = await device(server, 'phone', { fake: a.fake })
    expect(again.timers()).toEqual([])
  })

  it('signing out or loading the online save calls the waiting try off', async () => {
    const one = await justUploaded()
    await one.a.online.autoUpload()
    await one.a.online.signOut()
    expect(one.a.timers()).toEqual([])
    const two = await justUploaded()
    await two.a.online.autoUpload()
    expect(await two.a.online.downloadNow()).toMatchObject({ kind: 'loaded' })
    expect(two.a.timers()).toEqual([])
  })

  /** Automatic upload is on and nothing on screen says otherwise; the newer game goes up in the waiting try. */
  async function expectGoesOn(server: FakeOnlineServer, a: Awaited<ReturnType<typeof device>>, email = EMAIL) {
    expect(a.status()).toMatchObject({ autoPaused: null, conflict: null })
    expect(a.status().statusLine).toMatch(/^Saved online at/)
    expect(onlineState(a.status()).kind).toBe('synced')
    expect(a.timers().length).toBe(1)
    server.nowMs += MINUTE
    a.play()
    await a.fireTimer()
    expect(server.rows.get(email)!.save).toBe(serializeSave(a.state()))
  }

  for (const again of ['Replace', 'Save online'] as const) {
    it(`a Replace that arrived but whose reply was lost, then ${again} within the minute: no false banner, automatic upload goes on (M1)`, async () => {
      const server = serverAt(3)
      const a = await device(server, 'phone')
      await a.setBase(3)
      server.put(EMAIL, { save: server.rows.get(EMAIL)!.save, saveVersion: CURRENT_SAVE_VERSION, revision: 4, updatedAtMs: server.nowMs - 2 * MINUTE })
      server.minMsBetweenUploads = MINUTE
      a.play()
      await a.online.autoUpload()
      expect(a.status().autoPaused).toMatch(/changed on exe/)
      server.dropNextResponse()
      expect(await a.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'failed' })
      expect(a.status().statusLine).toMatch(/failed: no network$/)
      server.nowMs += 5_000
      a.play()
      expect(await a.online.uploadNow(again === 'Replace' ? { overwriteRevision: 4 } : undefined)).toMatchObject({ kind: 'tooSoon' })
      await expectGoesOn(server, a)
    })
  }

  it('the upload that arrived is known as its own, but the next request gets no network: the banner about the other device is gone', async () => {
    const server = serverAt(4, { updatedAtMs: createFakeOnlineServer().nowMs - 2 * MINUTE })
    const a = await device(server, 'phone')
    await a.online.autoUpload()
    expect(a.status().autoPaused).toMatch(/changed on exe/)
    server.dropNextResponse()
    await a.online.uploadNow({ overwriteRevision: 4 })
    a.play()
    const { uploadSave } = a.backend
    let sent = 0
    a.backend.uploadSave = (...args) => {
      if (++sent === 2) server.failNext('offline')
      return uploadSave(...args)
    }
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'failed' })
    expect(sent).toBe(2)
    expect(a.status()).toMatchObject({ autoPaused: null, conflict: null })
    expect(a.status().statusLine).toMatch(/failed: no network$/)
  })

  it('paused as too large, then small enough, but the reply is lost: Save online again within the minute ends the pause', async () => {
    const server = serverAt(3)
    const a = await device(server, 'phone')
    await a.setBase(3)
    server.minMsBetweenUploads = MINUTE
    a.play()
    server.maxSaveBytes = 10
    await a.online.autoUpload()
    expect(a.status().autoPaused).toMatch(/too large/)
    server.maxSaveBytes = 2_000_000
    server.dropNextResponse()
    await a.online.uploadNow()
    server.nowMs += 5_000
    a.play()
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'tooSoon' })
    await expectGoesOn(server, a)
  })

  it('a first upload that had no place, then got one but lost its reply: Save online again within the minute ends the pause', async () => {
    const server = serverAt(3)
    server.minMsBetweenUploads = MINUTE
    server.maxSaves = 1
    const a = await device(server, 'phone', { signedIn: false })
    await a.online.signUp('new@example.com', 'secret1')
    expect(a.status().autoPaused).toMatch(/no room/)
    server.maxSaves = 2
    server.dropNextResponse()
    await a.online.uploadNow()
    server.nowMs += 5_000
    a.play()
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'tooSoon' })
    await expectGoesOn(server, a, 'new@example.com')
  })

  it('a pause whose cause is gone ends with "too soon" too: the server looked at the size and the revision before the time', async () => {
    const { server, a } = await justUploaded()
    server.maxSaveBytes = 10
    await a.online.uploadNow()
    expect(a.status().autoPaused).toMatch(/too large/)
    server.maxSaveBytes = 2_000_000
    expect(await a.online.uploadNow()).toMatchObject({ kind: 'tooSoon' })
    await expectGoesOn(server, a)
  })

  it('a lost reply never ends a pause that is still true: damaged, too large, or another device since', async () => {
    const lost = async () => {
      const server = serverAt(3)
      const a = await device(server, 'phone')
      await a.setBase(3)
      server.minMsBetweenUploads = MINUTE
      a.play()
      server.dropNextResponse()
      await a.online.uploadNow()
      a.play()
      return { server, a }
    }
    const damaged = await lost()
    const state = damaged.a.state()
    damaged.a.store.getState().replaceState({ ...state, account: { ...state.account, zeny: Number.NaN } })
    await damaged.a.online.uploadNow()
    await damaged.a.online.uploadNow()
    expect(damaged.a.status().autoPaused).toMatch(/would not load again/)

    const large = await lost()
    large.server.maxSaveBytes = 10
    await large.a.online.uploadNow()
    await large.a.online.uploadNow()
    expect(large.a.status().autoPaused).toMatch(/too large/)

    const other = await lost()
    other.server.put(EMAIL, { save: serverAt(1).rows.get(EMAIL)!.save, saveVersion: CURRENT_SAVE_VERSION, revision: 9, updatedAtMs: other.server.nowMs })
    await other.a.online.autoUpload()
    expect(await other.a.online.uploadNow()).toMatchObject({ kind: 'confirmOverwrite' })
    expect(await other.a.online.uploadNow({ overwriteRevision: 9 })).toMatchObject({ kind: 'tooSoon' })
    expect(other.a.status().autoPaused).toMatch(/changed on exe/)
    expect(other.a.status().conflict).not.toBeNull()
    for (const { a } of [damaged, large, other]) expect(a.timers()).toEqual([])
  })

  it('a pause longer than the app expects: the try after a start is refused once and comes again when the server said', async () => {
    const { server, a } = await justUploaded()
    server.minMsBetweenUploads = 5 * MINUTE
    await a.online.autoUpload()
    const reopened = await device(server, 'phone', { fake: a.fake })
    // The app guesses a minute: 10 s are over.
    expect(reopened.timers()).toEqual([51_000])
    server.nowMs += 51_000
    const sent = uploads(server)
    await reopened.fireTimer()
    expect(uploads(server)).toBe(sent + 1)
    // 61 s are over: 239 s are left, and a second.
    expect(reopened.timers()).toEqual([240_000])
    server.nowMs += 240_000
    await reopened.fireTimer()
    expect(reopened.base()).toBe(5)
    expect(uploads(server)).toBe(sent + 2)
  })

  it('and if that one is refused as well it stops: two requests after a start, no loop', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    const reopened = await device(server, 'phone', { fake: a.fake })
    const sent = uploads(server)
    // The game is held at first: looking again must not use up a try.
    reopened.hold('Wait until time away has been worked out.')
    await reopened.fireTimer()
    reopened.hold(null)
    await reopened.fireTimer()
    await reopened.fireTimer()
    expect(uploads(server)).toBe(sent + 2)
    expect(reopened.timers()).toEqual([])
  })

  it('automatic upload paused while a try waits: the try sends nothing', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    server.maxSaveBytes = 10
    await a.online.uploadNow()
    expect(a.status().autoPaused).toMatch(/too large/)
    server.nowMs += MINUTE
    const sent = server.requests.length
    await a.fireTimer()
    expect(server.requests.length).toBe(sent)
  })

  it('a game imported while a try waits: nothing is owed any more, the try sends nothing', async () => {
    const { server, a } = await justUploaded()
    await a.online.autoUpload()
    expect(await a.local.importSaveText(serverAt(1).rows.get(EMAIL)!.save)).toEqual({ ok: true })
    server.nowMs += MINUTE
    const sent = server.requests.length
    await a.fireTimer()
    expect(server.requests.length).toBe(sent)
    expect(a.status().autoPaused).toBeNull()
  })
})
