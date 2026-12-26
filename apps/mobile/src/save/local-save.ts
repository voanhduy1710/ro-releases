import { createNewGame, parseSave, serializeSave, type GameState } from '@ro-idle/game-core'
import { getGameData } from '../data/game-data.ts'
import { whenText } from './when-text.ts'
import type { StoreApi } from 'zustand/vanilla'
import { elapsedSince } from '../store/elapsed.ts'
import { createSaver, type SaveResult } from './autosave.ts'
import { readEnvelope, wrapSave, type OnlineLink } from './envelope.ts'
import { importSave } from './export-import.ts'
import { SAVE_FILES, UNLOADABLE_SAVE, createSaveFile, type PassedOver } from './save-file.ts'
import type { SaveStatus } from './save-status.ts'
import type { SaveStorage } from './save-storage.ts'

export interface LocalSaveDeps {
  storage: SaveStorage
  appVersion: string
  /** The wall clock. */
  nowMs(): number
  /** The running game: read for saving, swapped for loading and importing. */
  game: {
    getState(): GameState
    replaceState(state: GameState): void
    /** True while time away is being made up: the game is behind the clock and must not be saved. */
    isCatchingUp(): boolean
  }
  /** Hands the loop real time the loaded game has not played yet. */
  owe(gapMs: number): void
  status: StoreApi<SaveStatus>
  setTimer(callback: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
  /** One line for the developer's log; never shown on screen. */
  log(line: string): void
}

/** What a button's action gives back: done, or a sentence for the screen saying why not. */
export type Done = { ok: true } | { ok: false; message: string }

export interface LocalSave {
  /** Keeps the current game as a Load Backup, then starts over locally, preserving the last rates. */
  hardReset(): Promise<Done>
  /**
   * Reads the save once, at the start of the app. With a save: the game is swapped in and the time since it was
   * written is handed to the loop as time away; the result names both. Without one, or when the start is
   * blocked (see `SaveStatus`), null: the new game the store began with stays.
   */
  loadOnStart(): Promise<{ state: GameState; gapMs: number } | null>
  /** The "Save now" button: writes even when nothing changed. */
  saveNow(): Promise<SaveResult>
  /**
   * Saves, and gives the save text exactly as the file now holds it. When the game cannot be saved, the text is the
   * running game; when that would not load again either, it is the last good save on the device. `note` says which.
   */
  exportSave(): Promise<{ ok: true; text: string; note?: string } | { ok: false; message: string }>
  /** Replaces the game with the one in `text`, if the text is a whole, valid save. Otherwise nothing changes. */
  importSaveText(text: string): Promise<Done>
  /** Brings back the game the last import replaced (and keeps the imported one in its place, to undo again). */
  undoImport(): Promise<Done>
  /** Reset recovery copy, otherwise the newest usable backup; no files change. Loading uses the safe import path. */
  backupText(): Promise<string | null>
  /** While the start is blocked: the newest save file as it lies on the device, for the player to copy. */
  blockedSaveText(): Promise<string | null>
  /**
   * Blocked by unreadable files only: the player gives them up. Before the first save every one of them is moved
   * to a set-aside file of its own (see `SAVE_FILES`); none is deleted or written over.
   */
  startNewGame(): void
  /** The app came to the front, or left it. */
  foreground(): void
  background(): Promise<SaveResult>
  /** How the game on this device stands to the online save (stage 7); null: never synced. */
  onlineLink(): OnlineLink | null
  /**
   * The link changed (an upload worked, or its answer was lost): remembered at once and written to the device
   * with a save made now.
   */
  setOnlineLink(link: OnlineLink | null): Promise<SaveResult>
  /**
   * Replaces the game with one loaded from the online save. The game being played is saved first and kept as
   * `before-online-load`; the new game is written with `link` and stamped `gapMs` before now (the time it still
   * has to make up, so a restart before that is done makes it up again), and only then swapped in. When any
   * write fails nothing has been replaced.
   */
  replaceWithOnline(state: GameState, link: OnlineLink, gapMs: number): Promise<Done>
}

const WHY: Record<PassedOver['why'], string> = {
  damaged: 'it was cut short or damaged',
  invalid: 'what it holds is not a game this version can read',
  unreadable: 'the device would not open it'
}

/** The local save of the app: loading at the start, saving by timer, button and on leaving, export and import. */
export function createLocalSave(deps: LocalSaveDeps): LocalSave {
  const { status, game } = deps
  const file = createSaveFile(deps.storage, deps.appVersion, (line) => deps.log(`save file: ${line}`))
  // How the game stands to the online save (stage 7). Read from the file at the start, set by online save.
  let link: OnlineLink | null = null

  const saver = createSaver({
    write: (state, savedAtWallMs, mode, online) => file.write(state, savedAtWallMs, mode, online === undefined ? link : online),
    getState: game.getState,
    heldBy() {
      const { phase } = status.getState()
      if (phase === 'loading') return 'The save is still being loaded.'
      if (phase === 'blocked') return 'Saving is off until the save on this device has been dealt with.'
      return game.isCatchingUp() ? 'Time away is still being worked out.' : null
    },
    nowMs: deps.nowMs,
    setTimer: deps.setTimer,
    clearTimer: deps.clearTimer,
    onResult(result) {
      if (result.kind === 'saved') status.setState({ lastSavedAtWallMs: result.atWallMs, lastProblem: null })
      if (result.kind === 'failed') {
        status.setState({
          lastProblem: result.message.startsWith(UNLOADABLE_SAVE)
            ? 'The game has a problem that stops it from being saved, so it was not written. Your last good save on this device is kept as it was; progress since then may be lost. Choose "Export" to keep a copy of that save, then close the game and open it again.'
            : 'The game could not be saved. It is tried again every minute. Until it works, choose "Export" to keep the game as a text.'
        })
        deps.log(`save failed: ${result.message}`)
      }
    }
  })

  /** The running game as a save text, or null when it would not load again. */
  function runningGameText(): string | null {
    try {
      const text = serializeSave(game.getState())
      return 'state' in parseSave(text, undefined, getGameData()) ? text : null
    } catch {
      return null
    }
  }

  /**
   * Saves `state` over the game on the device, then swaps it in; the game it replaces is kept. An imported game
   * does not descend from the online save: it is written with no online link, so the next upload asks first.
   */
  async function replaceGame(state: GameState, failure: string): Promise<Done> {
    const written = await saver.replaceWith(
      state,
      () => {
        link = null
        game.replaceState(state)
      },
      { online: null }
    )
    if (written.kind !== 'saved') return { ok: false, message: failure }
    status.setState({ canUndoImport: true })
    return { ok: true }
  }

  return {
    async hardReset() {
      if (status.getState().phase !== 'ready' || status.getState().resetting || game.isCatchingUp()) {
        return { ok: false, message: 'Wait until the game has finished loading and calculating time away.' }
      }
      status.setState({ resetting: true })
      try {
        // The loop waits while resetting, so this snapshot is exactly what the backup must restore.
        const before = game.getState()
        const fresh = createNewGame(deps.nowMs())
        fresh.settings = { ...fresh.settings, expRate: before.settings.expRate, dropRate: before.settings.dropRate, ...(before.settings.ratesFrom !== undefined && { ratesFrom: before.settings.ratesFrom }) }
        const kept = await saver.saveNow({ force: true })
        if (kept.kind === 'notNow') return { ok: false, message: kept.why }
        if (kept.kind !== 'saved') return { ok: false, message: 'Your current game could not be backed up, so nothing was reset.' }
        const backup = wrapSave(kept.text, kept.atWallMs, deps.appVersion, link)
        try {
          await deps.storage.write(SAVE_FILES.beforeReset, backup)
          if (await deps.storage.read(SAVE_FILES.beforeReset) !== backup) throw new Error('backup read-back did not match')
        } catch (error) {
          deps.log(`reset backup failed: ${error instanceof Error ? error.message : String(error)}`)
          return { ok: false, message: 'Your current game could not be backed up, so nothing was reset.' }
        }
        // The normal replacement path keeps current as before-import before writing the fresh game.
        // Clearing its ancestry makes a later automatic upload pause instead of replacing the online game.
        return await replaceGame(fresh, 'The new game could not be saved, so nothing was reset. Your backup is kept.')
      } finally {
        status.setState({ resetting: false })
      }
    },

    async loadOnStart() {
      const outcome = await file.load()
      if (outcome.kind !== 'none') {
        for (const passed of outcome.passedOver) deps.log(`save file ${passed.file} passed over (${passed.why}): ${passed.detail}`)
      }
      if (outcome.kind === 'blocked') {
        status.setState({ phase: 'blocked', blocked: outcome.reason })
        return null
      }
      const canUndoImport = (await file.loadBeforeImport()) !== null
      if (outcome.kind === 'none') {
        status.setState({ phase: 'ready', canUndoImport })
        return null
      }

      const gapMs = elapsedSince(outcome.savedAtWallMs, deps.nowMs())
      link = outcome.online
      game.replaceState(outcome.state)
      // The loaded game is what the device holds; writing it back now would stamp it with this moment and lose the gap.
      saver.noteSaved(outcome.state)
      deps.owe(gapMs)
      const broken = outcome.passedOver[0]
      // The temporary file holds the newest save in full; only an older file is worth telling the player about.
      const older = outcome.from !== SAVE_FILES.current && outcome.from !== SAVE_FILES.temp
      status.setState({
        phase: 'ready',
        canUndoImport,
        lastSavedAtWallMs: outcome.savedAtWallMs,
        loadNotice:
          older && broken !== undefined
            ? `The newest save could not be used: ${WHY[broken.why]}. An older save was loaded instead (${outcome.from}), made ${new Date(outcome.savedAtWallMs).toLocaleString()}. The file that could not be used is kept.`
            : null
      })
      return { state: outcome.state, gapMs }
    },

    saveNow: () => saver.saveNow({ force: true }),

    async exportSave() {
      const result = await saver.saveNow({ force: true })
      if (result.kind === 'saved') return { ok: true, text: result.text }
      if (result.kind !== 'failed') return { ok: false, message: result.kind === 'notNow' ? result.why : 'The game could not be saved, so there is nothing to export yet.' }
      // Only what an import would take is handed out. Nothing is written here.
      const running = runningGameText()
      if (running !== null) return { ok: true, text: running, note: 'The game could not be saved on this device. This text is your game as it is now.' }
      const kept = await file.newestGood()
      if (kept === null) return { ok: false, message: 'The running game has a problem and would not load again, and there is no good save on this device. So there is nothing to export.' }
      return { ok: true, text: kept.save, note: `The running game has a problem and would not load again. This text is your last good save, from ${whenText(kept.savedAtWallMs, deps.nowMs())}.` }
    },

    async importSaveText(text) {
      if (status.getState().phase !== 'ready') return { ok: false, message: 'Importing is off until the save on this device has been dealt with.' }
      const read = importSave(text)
      if (!read.ok) {
        deps.log(`import refused (${read.reason}): ${read.detail}`)
        return { ok: false, message: read.message }
      }
      // First the game being replaced, as it is now: that is what "undo" must bring back.
      const kept = await saver.saveNow()
      if (kept.kind === 'notNow') return { ok: false, message: kept.why }
      if (kept.kind === 'failed') return { ok: false, message: 'Your current game could not be saved first, so nothing was replaced.' }
      return replaceGame(read.state, 'The imported game could not be written to this device, so nothing was replaced.')
    },

    async undoImport() {
      if (status.getState().phase !== 'ready' || game.isCatchingUp()) return { ok: false, message: 'Wait until the game has finished loading and calculating time away.' }
      const before = await file.loadBeforeImport()
      if (before === null) return { ok: false, message: 'The game from before the import is no longer there.' }
      // The undo can itself be undone: keep the live game, including progress since its last autosave.
      const kept = await saver.saveNow()
      if (kept.kind === 'notNow') return { ok: false, message: kept.why }
      if (kept.kind === 'failed') return { ok: false, message: 'Your current game could not be saved first, so nothing was changed.' }
      return replaceGame(before, 'The earlier game could not be written to this device, so nothing was changed.')
    },

    async backupText() {
      // Keep reset recovery available even after newer autosaves of the fresh game have rotated.
      const resetBackup = await deps.storage.read(SAVE_FILES.beforeReset).catch(() => null)
      if (resetBackup !== null) {
        const read = readEnvelope(resetBackup)
        if ('envelope' in read && importSave(read.envelope.save).ok) return read.envelope.save
      }
      let newest: { at: number; save: string } | null = null
      for (const name of [SAVE_FILES.beforeImport, SAVE_FILES.beforeOnlineLoad, SAVE_FILES.previous, ...SAVE_FILES.backups]) {
        const text = await deps.storage.read(name).catch(() => null)
        if (text === null) continue
        const read = readEnvelope(text)
        if ('problem' in read) continue
        if ((newest === null || read.envelope.savedAtWallMs > newest.at) && importSave(read.envelope.save).ok) newest = { at: read.envelope.savedAtWallMs, save: read.envelope.save }
      }
      return newest?.save ?? null
    },

    blockedSaveText: () => file.rawText(),

    startNewGame() {
      if (status.getState().blocked !== 'unreadable') return
      file.newGameAfterBlock()
      status.setState({ phase: 'ready', blocked: null })
    },

    foreground: () => saver.foreground(),
    background: () => saver.background(),

    onlineLink: () => link,

    setOnlineLink(next) {
      link = next
      return saver.saveNow({ force: true })
    },

    async replaceWithOnline(state, next, gapMs) {
      if (status.getState().phase !== 'ready') return { ok: false, message: 'Loading is off until the save on this device has been dealt with.' }
      // First the game being replaced, as it is now: that is what `before-online-load` must keep.
      const kept = await saver.saveNow({ force: true })
      if (kept.kind === 'notNow') return { ok: false, message: kept.why }
      if (kept.kind === 'failed') return { ok: false, message: 'Your current game could not be saved first, so nothing was replaced.' }
      const written = await saver.replaceWith(
        state,
        () => {
          link = next
          game.replaceState(state)
        },
        { mode: 'replacingOnline', online: next, savedAtWallMs: deps.nowMs() - Math.max(0, gapMs) }
      )
      if (written.kind !== 'saved') return { ok: false, message: 'The online game could not be written to this device, so nothing was replaced.' }
      return { ok: true }
    }
  }
}
