import { CURRENT_SAVE_VERSION, createNewGame, parseSave, serializeSave, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { createGameStore } from '../store/game-store.ts'
import { AUTOSAVE_INTERVAL_MS } from './autosave.ts'
import { wrapSave } from './envelope.ts'
import { createFakeStorage, type FakeStorage } from './fake-storage.ts'
import { createLocalSave } from './local-save.ts'
import { createSaveStatus } from './save-status.ts'
import { VERSION_1_SAVE } from './version-1-save.fixture.ts'
import { SAVE_FILES } from './save-file.ts'

const data = getGameData()
const newCharacter = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

/** One run of the app on the given storage: its own store, status and clock, as after a fresh start. */
function app(fake: FakeStorage = createFakeStorage(), startClock = 1_000_000) {
  let clock = startClock
  const store = createGameStore(data, 1)
  const status = createSaveStatus()
  const owed: number[] = []
  const log: string[] = []
  const timers = new Map<number, { at: number; callback: () => void }>()
  let nextTimer = 1
  const save = createLocalSave({
    storage: fake.storage,
    appVersion: '0.1.0',
    nowMs: () => clock,
    game: {
      getState: () => store.getState().state,
      replaceState: (state) => store.getState().replaceState(state),
      isCatchingUp: () => store.getState().away?.done === false
    },
    owe: (gapMs) => void owed.push(gapMs),
    status,
    setTimer: (callback, ms) => {
      timers.set(nextTimer, { at: clock + ms, callback })
      return nextTimer++
    },
    clearTimer: (handle) => void timers.delete(handle as number),
    log: (line) => void log.push(line)
  })
  return {
    fake,
    save,
    store,
    status,
    owed,
    log,
    state: () => store.getState().state,
    wait: (ms: number) => void (clock += ms),
    /** Runs the automatic save's timer if it has come due, and lets the write finish. */
    async tick(): Promise<void> {
      for (const [handle, timer] of [...timers]) {
        if (timer.at > clock) continue
        timers.delete(handle)
        timer.callback()
      }
      for (let turn = 0; turn < 50; turn++) await Promise.resolve()
    }
  }
}

/** An app that has started with no save and has a character who has played a little. */
async function playing(fake?: FakeStorage) {
  const run = app(fake)
  await run.save.loadOnStart()
  expect(run.store.getState().dispatch(newCharacter('Aya'))).toBeNull()
  run.store.getState().skip(5_000)
  return run
}

describe('hard reset', () => {
  it('starts at first launch with the last rates, and Load Backup restores the exact prior game after autosaves', async () => {
    const run = await playing()
    const previous = run.state()
    run.store.getState().replaceState({ ...previous, settings: { ...previous.settings, expRate: 500, dropRate: 300, ratesFrom: 'server-v2', debug: true }, account: { ...previous.account, zeny: 1234 } })
    const before = run.state()
    expect(await run.save.hardReset()).toEqual({ ok: true })
    const fresh = createNewGame(1_000_000)
    expect(run.state()).toEqual({ ...fresh, settings: { ...fresh.settings, expRate: 500, dropRate: 300, ratesFrom: 'server-v2' } })
    expect(run.save.onlineLink()).toBeNull()
    expect(run.status.getState().resetting).toBe(false)
    run.wait(120_000)
    await run.save.saveNow()
    const backup = await run.save.backupText()
    expect(backup).toBe(serializeSave(before))
    expect(parseSave(backup!, undefined, data)).toEqual({ state: before })
    expect(await run.save.importSaveText(backup!)).toEqual({ ok: true })
    expect(run.state()).toEqual(before)
  })

  it.each(['refuse', 'silent', 'torn'] as const)('does not reset when the dedicated backup write is %s', async (fault) => {
    const run = await playing()
    const before = run.state()
    run.fake.setFaults((call) => call.kind === 'write' && call.name === SAVE_FILES.beforeReset ? fault : null)
    expect(await run.save.hardReset()).toMatchObject({ ok: false })
    expect(run.state()).toBe(before)
    expect(run.status.getState().resetting).toBe(false)
    const restarted = app(run.fake)
    expect((await restarted.save.loadOnStart())?.state).toEqual(before)
  })

  it('does not reset during loading or catch-up', async () => {
    const loading = app()
    expect(await loading.save.hardReset()).toMatchObject({ ok: false })
    expect(loading.fake.calls).toEqual([])
    const run = await playing()
    run.store.getState().setAway({ awayMs: 1_000, coveredMs: 0, done: false })
    const before = run.state()
    expect(await run.save.hardReset()).toMatchObject({ ok: false })
    expect(run.state()).toBe(before)
  })
})

describe('the start of the app', () => {
  it('offers a valid backup, safely loads it and preserves the replaced game for undo', async () => {
    const run = await playing()
    expect(await run.save.backupText()).toBeNull()
    await run.save.saveNow()
    run.wait(60_000)
    run.store.getState().replaceState({ ...run.state(), account: { ...run.state().account, zeny: 1234 } })
    await run.save.saveNow()
    const backup = await run.save.backupText()
    expect(backup).not.toBeNull()
    expect(await run.save.importSaveText(backup!)).toEqual({ ok: true })
    expect(run.state().account.zeny).toBe(0)
    expect(await run.save.undoImport()).toEqual({ ok: true })
    expect(run.state().account.zeny).toBe(1234)
  })
  it('with no save: a new game, ready to be saved', async () => {
    const run = app()
    const before = run.state()
    expect(await run.save.loadOnStart()).toBeNull()
    expect(run.state()).toBe(before)
    expect(run.status.getState()).toMatchObject({ phase: 'ready', blocked: null, lastSavedAtWallMs: null, loadNotice: null })
    expect(run.owed).toEqual([])
  })

  it('with a save: the same game, and the time since it was written handed over as time away', async () => {
    const first = await playing()
    const saved = first.state()
    expect(await first.save.saveNow()).toMatchObject({ kind: 'saved', atWallMs: 1_000_000 })

    const second = app(first.fake, 1_000_000 + 3_600_000)
    const loaded = await second.save.loadOnStart()
    expect(loaded?.gapMs).toBe(3_600_000)
    expect(loaded?.state).toEqual(saved)
    expect(second.state()).toBe(loaded?.state)
    expect(second.owed).toEqual([3_600_000])
    expect(second.status.getState()).toMatchObject({ phase: 'ready', lastSavedAtWallMs: 1_000_000, loadNotice: null })
    // And it plays on from there.
    second.store.getState().skip(60_000)
    expect(second.state().clockMs).toBe(saved.clockMs + 60_000)
  })

  it('a clock set back since the save gives no time away, and nothing breaks', async () => {
    const first = await playing()
    await first.save.saveNow()
    const second = app(first.fake, 1_000_000 - 86_400_000)
    expect((await second.save.loadOnStart())?.gapMs).toBe(0)
    expect(second.owed).toEqual([0])
    expect(await second.save.saveNow()).toMatchObject({ kind: 'saved', atWallMs: 1_000_000 - 86_400_000 })
  })

  it('does not save before the save has been read: the empty new game must not replace it', async () => {
    const first = await playing()
    await first.save.saveNow()
    const fileBefore = first.fake.files.get('current')

    const second = app(first.fake)
    second.save.foreground()
    expect(await second.save.saveNow()).toMatchObject({ kind: 'notNow' })
    expect(await second.save.background()).toMatchObject({ kind: 'notNow' })
    expect(first.fake.files.get('current')).toBe(fileBefore)
  })

  it('does not write the loaded game back before it has been played on: leaving at once keeps the gap', async () => {
    const first = await playing()
    await first.save.saveNow()
    const fileBefore = first.fake.files.get('current')
    const second = app(first.fake, 1_000_000 + 7_200_000)
    await second.save.loadOnStart()
    expect(await second.save.background()).toEqual({ kind: 'unchanged' })
    expect(first.fake.files.get('current')).toBe(fileBefore)
  })

  it('does not save while time away is being made up', async () => {
    const run = await playing()
    run.store.getState().setAway({ awayMs: 100_000, coveredMs: 10_000, done: false })
    expect(await run.save.saveNow()).toEqual({ kind: 'notNow', why: 'Time away is still being worked out.' })
    run.store.getState().setAway({ awayMs: 100_000, coveredMs: 100_000, done: true })
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
  })

  it('a damaged main file: the backup is loaded and the player is told which and why', async () => {
    const first = await playing()
    await first.save.saveNow()
    const older = first.state()
    first.store.getState().skip(60_000)
    first.wait(60_000)
    await first.save.saveNow()
    const current = first.fake.files.get('current') ?? ''
    first.fake.files.set('current', current.slice(0, current.length / 2))
    first.fake.files.delete('current.tmp')

    const second = app(first.fake, 1_000_000 + 120_000)
    const loaded = await second.save.loadOnStart()
    expect(loaded?.state).toEqual(older)
    expect(loaded?.gapMs).toBe(120_000)
    expect(second.status.getState().loadNotice).toMatch(/could not be used: it was cut short or damaged\. An older save was loaded instead \(previous\)/)
    expect(second.log[0]).toMatch(/^save file current passed over \(damaged\)/)
  })

  it('a save from a newer version: nothing starts, nothing is written, the text can be copied', async () => {
    const fake = createFakeStorage()
    const newer = wrapSave(serializeSave({ ...createNewGame(1), version: CURRENT_SAVE_VERSION + 1 }), 5, '9.0.0')
    fake.files.set('current', newer)
    const run = app(fake)
    const before = run.state()
    run.save.foreground()
    expect(await run.save.loadOnStart()).toBeNull()
    expect(run.status.getState()).toMatchObject({ phase: 'blocked', blocked: 'newerVersion' })
    expect(run.state()).toBe(before)

    expect(await run.save.saveNow()).toMatchObject({ kind: 'notNow' })
    expect(await run.save.background()).toMatchObject({ kind: 'notNow' })
    expect(await run.save.importSaveText(serializeSave(createNewGame(2)))).toMatchObject({ ok: false })
    run.save.startNewGame()
    expect(run.status.getState().phase).toBe('blocked')
    run.wait(10 * AUTOSAVE_INTERVAL_MS)
    await run.tick()
    expect([...fake.files]).toEqual([['current', newer]])
    expect(await run.save.blockedSaveText()).toBe(newer)
  })

  it('files that cannot be read: blocked until the player starts a new game, and every old file is set aside', async () => {
    const fake = createFakeStorage()
    fake.files.set('current', 'what is left of a save')
    fake.files.set('previous', 'what is left of the save before')
    fake.files.set('backup-1', 'a file the device will not open')
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'backup-1' ? 'refuse' : null))
    const run = app(fake)
    await run.save.loadOnStart()
    expect(run.status.getState()).toMatchObject({ phase: 'blocked', blocked: 'unreadable' })
    expect(await run.save.saveNow()).toMatchObject({ kind: 'notNow' })

    fake.setFaults(() => null)
    run.save.startNewGame()
    expect(run.status.getState()).toMatchObject({ phase: 'ready', blocked: null })
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    expect(fake.files.get('set-aside-1-current')).toBe('what is left of a save')
    expect(fake.files.get('set-aside-1-previous')).toBe('what is left of the save before')
    expect(fake.files.get('set-aside-1-backup-1')).toBe('a file the device will not open')
  })
})

describe('saving', () => {
  it('saves by itself a minute after coming to the front', async () => {
    const run = await playing()
    run.save.foreground()
    run.wait(AUTOSAVE_INTERVAL_MS - 1)
    await run.tick()
    expect(run.fake.files.has('current')).toBe(false)
    run.wait(1)
    await run.tick()
    expect(run.status.getState().lastSavedAtWallMs).toBe(1_000_000 + AUTOSAVE_INTERVAL_MS)
    expect(JSON.parse(run.fake.files.get('current') ?? '')).toMatchObject({ savedAtWallMs: 1_000_000 + AUTOSAVE_INTERVAL_MS, appVersion: '0.1.0' })
  })

  it('tells the player when a save failed, and clears that when one works again', async () => {
    const run = await playing()
    run.fake.setFaults((call) => (call.kind === 'write' ? 'refuse' : null))
    expect(await run.save.saveNow()).toMatchObject({ kind: 'failed' })
    expect(run.status.getState()).toMatchObject({ lastProblem: expect.stringContaining('could not be saved'), lastSavedAtWallMs: null })
    expect(run.log).toEqual(['save failed: fake storage: write current.tmp failed'])
    run.fake.setFaults(() => null)
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    expect(run.status.getState()).toMatchObject({ lastProblem: null, lastSavedAtWallMs: 1_000_000 })
  })

  it('a game that would not load again is not saved: the save fails, says why in the log, and the file is kept (F2)', async () => {
    const run = await playing()
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    const filesBefore = new Map(run.fake.files)
    run.store.getState().replaceState({ ...run.state(), rngState: Number.NaN })
    expect(await run.save.saveNow()).toMatchObject({ kind: 'failed' })
    // Honest: trying again a minute later will not help this game.
    expect(run.status.getState().lastProblem).toBe(
      'The game has a problem that stops it from being saved, so it was not written. Your last good save on this device is kept as it was; progress since then may be lost. Choose "Export" to keep a copy of that save, then close the game and open it again.'
    )
    expect(run.log.at(-1)).toMatch(/^save failed: the save would not load again, so nothing was written: .*rngState/)
    expect(run.fake.files).toEqual(filesBefore)
  })
})

describe('export while the game cannot be saved', () => {
  it('the device refuses to write: the running game is exported, and it loads on a fresh install', async () => {
    const run = await playing()
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    run.store.getState().skip(5_000)
    run.fake.setFaults((call) => (call.kind === 'read' ? null : 'refuse'))
    const filesBefore = new Map(run.fake.files)
    const exported = await run.save.exportSave()
    expect(exported).toEqual({ ok: true, text: serializeSave(run.state()), note: 'The game could not be saved on this device. This text is your game as it is now.' })
    expect(run.fake.files).toEqual(filesBefore)
    const other = app()
    await other.save.loadOnStart()
    expect(await other.save.importSaveText((exported as { text: string }).text)).toEqual({ ok: true })
    expect(other.state()).toEqual(run.state())
  })

  it('the game would not load again: the last good save is exported, and said to be that', async () => {
    const run = await playing()
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    const good = serializeSave(run.state())
    run.store.getState().replaceState({ ...run.state(), rngState: Number.NaN })
    const exported = await run.save.exportSave()
    expect(exported).toMatchObject({ ok: true, text: good, note: expect.stringMatching(/would not load again\. This text is your last good save, from today \d\d:\d\d\.$/) })
  })

  it('the game would not load again and the device holds no good save: says why there is nothing', async () => {
    const run = await playing()
    run.store.getState().replaceState({ ...run.state(), rngState: Number.NaN })
    expect(await run.save.exportSave()).toEqual({ ok: false, message: expect.stringContaining('there is no good save on this device') })
  })

  it('a write that stopped half-way: the newest good file is found, whichever holds it', async () => {
    const run = await playing()
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    const good = serializeSave(run.state())
    run.fake.files.set('previous', run.fake.files.get('current')!)
    run.fake.files.set('current', run.fake.files.get('current')!.slice(0, 100))
    run.store.getState().replaceState({ ...run.state(), rngState: Number.NaN })
    expect(await run.save.exportSave()).toMatchObject({ ok: true, text: good })
  })
})

describe('export and import', () => {
  it('keeps progress since the last autosave when undo itself is undone', async () => {
    const run = await playing()
    await run.save.importSaveText(serializeSave(createNewGame(9)))
    run.store.getState().skip(30_000)
    const playedImportedGame = run.state()
    expect(await run.save.undoImport()).toEqual({ ok: true })
    expect(await run.save.undoImport()).toEqual({ ok: true })
    expect(run.state()).toEqual(playedImportedGame)
  })

  it('refuses undo while catch-up is running and preserves the current game and files', async () => {
    const run = await playing()
    expect(await run.save.importSaveText(serializeSave(createNewGame(9)))).toEqual({ ok: true })
    run.store.getState().setAway({ awayMs: 90_000, coveredMs: 0, done: false })
    const before = run.state()
    const files = new Map(run.fake.files)
    expect(await run.save.undoImport()).toMatchObject({ ok: false })
    expect(run.state()).toBe(before)
    expect(run.fake.files).toEqual(files)
  })

  it('exports the very text the file holds, and that text imports into a fresh install', async () => {
    const first = await playing()
    const exported = await first.save.exportSave()
    if (!exported.ok) throw new Error(exported.message)
    expect(exported.text).toBe(serializeSave(first.state()))
    expect(JSON.parse(first.fake.files.get('current') ?? '')).toMatchObject({ save: exported.text })

    const second = app()
    await second.save.loadOnStart()
    expect(await second.save.importSaveText(`  ${exported.text.slice(0, 50)}\n${exported.text.slice(50)}\n`)).toEqual({ ok: true })
    expect(second.state()).toEqual(first.state())
    // The import is on the device at once, stamped with the moment of the import: it grants no time away.
    const third = app(second.fake, 1_000_000)
    expect(await third.save.loadOnStart()).toMatchObject({ gapMs: 0 })
    expect(third.state()).toEqual(first.state())
  })

  it('a broken text changes nothing: the game is the same object as before (Review Focus 1)', async () => {
    const run = await playing()
    await run.save.saveNow()
    const text = serializeSave(run.state())
    const half = text.slice(0, text.length / 2)
    const newer = serializeSave({ ...run.state(), version: CURRENT_SAVE_VERSION + 1 })
    const before = run.state()
    const filesBefore = new Map(run.fake.files)

    expect(await run.save.importSaveText('hello')).toMatchObject({ ok: false, message: expect.stringContaining('not a save text') })
    expect(await run.save.importSaveText(half)).toMatchObject({ ok: false, message: expect.stringContaining('Copy the whole text again') })
    expect(await run.save.importSaveText(half.slice(0, -1))).toMatchObject({ ok: false, message: expect.stringContaining('Copy the whole text again') })
    expect(await run.save.importSaveText(newer)).toMatchObject({ ok: false, message: expect.stringContaining('newer version') })
    expect(run.state()).toBe(before)
    expect(run.fake.files).toEqual(filesBefore)
    expect(run.log.map((line) => line.split(':')[0])).toEqual(['import refused (notASave)', 'import refused (damaged)', 'import refused (damaged)', 'import refused (newerVersion)'])
  })

  it('an import that cannot be written replaces nothing', async () => {
    const run = await playing()
    await run.save.saveNow()
    const before = run.state()
    run.fake.setFaults((call) => (call.kind === 'write' ? 'torn' : null))
    expect(await run.save.importSaveText(serializeSave(createNewGame(9)))).toMatchObject({ ok: false, message: expect.stringContaining('nothing was replaced') })
    expect(run.state()).toBe(before)
    run.fake.setFaults(() => null)
    const restarted = app(run.fake)
    expect((await restarted.save.loadOnStart())?.state).toEqual(before)
  })

  it('keeps the game an import replaced, as it was at that moment, and brings it back on undo', async () => {
    const run = await playing()
    await run.save.saveNow()
    run.store.getState().skip(30_000)
    const replaced = run.state()
    const imported: GameState = { ...createNewGame(9), clockMs: 777 }
    expect(run.status.getState().canUndoImport).toBe(false)

    expect(await run.save.importSaveText(serializeSave(imported))).toEqual({ ok: true })
    expect(run.state()).toEqual(imported)
    expect(run.status.getState().canUndoImport).toBe(true)
    // A restart still offers the undo.
    const restarted = app(run.fake)
    await restarted.save.loadOnStart()
    expect(restarted.status.getState().canUndoImport).toBe(true)

    expect(await restarted.save.undoImport()).toEqual({ ok: true })
    expect(restarted.state()).toEqual(replaced)
    // Undo can be undone: the imported game took the place of the one brought back.
    expect(await restarted.save.undoImport()).toEqual({ ok: true })
    expect(restarted.state()).toEqual(imported)
  })

  it("imports a version 1 save made by stage 2's code, and the game plays on", async () => {
    const run = await playing()
    expect(await run.save.importSaveText(VERSION_1_SAVE)).toEqual({ ok: true })
    expect(run.state().version).toBe(CURRENT_SAVE_VERSION)
    expect(Object.keys(run.state().characters)).toEqual(['c1', 'c2'])
    run.store.getState().skip(600_000)
    expect(run.state().clockMs).toBe(3_900 + 600_000)
    // Saved as the current version from now on.
    const restarted = app(run.fake)
    expect((await restarted.save.loadOnStart())?.state.version).toBe(CURRENT_SAVE_VERSION)
  })
})

describe('size', () => {
  it('a game with 50,000 pieces of equipment saves to under 2 MB', async () => {
    const run = await playing()
    const { dispatch } = run.store.getState()
    expect(dispatch({ kind: 'setDebug', on: true })).toBeNull()
    for (const amount of [30_000, 20_000]) expect(dispatch({ kind: 'debugGiveItem', itemId: 1201, amount, refine: 7 })).toBeNull()
    expect(Object.keys(run.state().account.storage.pieces).length).toBeGreaterThanOrEqual(50_000)
    expect(await run.save.saveNow()).toMatchObject({ kind: 'saved' })
    expect((run.fake.files.get('current') ?? '').length).toBeLessThan(2_000_000)
    const restarted = app(run.fake)
    expect((await restarted.save.loadOnStart())?.state).toEqual(run.state())
  })
})
