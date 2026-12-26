import { parseSave, serializeSave, type GameState } from '@ro-idle/game-core'
import { getGameData } from '../data/game-data.ts'
import { readEnvelope, wrapSave, type OnlineLink } from './envelope.ts'
import type { SaveStorage } from './save-storage.ts'

/**
 * The save files, in the order loading tries them:
 * - `current`: the save. `current.tmp`: the same text, written first (see `write`).
 * - `previous`: the save before the last one, about a minute older.
 * - `backup-1` … `backup-3`: older saves, shifted one place on the first save after each start of the app and
 *   then every `SAVES_PER_BACKUP` saves.
 *
 * And some that loading never tries by itself:
 * - `set-aside-<n>-<file>` (e.g. `set-aside-1-current`): a save file that could not be loaded, kept instead of being
 *   written over; also a copy of `current` made when the game was started from an older file. `1` is the newest;
 *   each new one shifts the others on, and only the `SET_ASIDES_KEPT` newest of each file are kept.
 *   (Builds before 0.2.0 kept one `set-aside` file, written over each time; it is left where it is.)
 * - `before-import`: the game an import replaced.
 * - `before-online-load`: the game a "Load online" replaced (stage 7).
 * - `before-reset`: the verified recovery copy made before Hard reset; Load Backup keeps offering it after autosaves.
 */
export const SAVE_FILES = {
  current: 'current',
  temp: 'current.tmp',
  previous: 'previous',
  backups: ['backup-1', 'backup-2', 'backup-3'],
  setAside: 'set-aside',
  beforeImport: 'before-import',
  beforeReset: 'before-reset',
  beforeOnlineLoad: 'before-online-load'
} as const

/** How the message of a write refused because the game would not load again begins. */
export const UNLOADABLE_SAVE = 'the save would not load again'

const LOAD_ORDER: readonly string[] = [SAVE_FILES.current, SAVE_FILES.temp, SAVE_FILES.previous, ...SAVE_FILES.backups]

/**
 * Saves between two shifts of the backups (builder's call). At one save a minute the three backups are about
 * 10, 20 and 30 minutes old: `previous` covers a write that went wrong, the backups cover a save that was
 * written whole but holds a game gone wrong, for long enough to notice.
 */
export const SAVES_PER_BACKUP = 10

/**
 * Set-aside copies kept of each file (builder's call): enough for a few bad starts in a row, few enough that a
 * device (the browser's 5 MB in development above all) does not fill up with them. Shifting them on needs no
 * reads, so finding a place for one never costs a read of a large file and can never run out of names.
 */
export const SET_ASIDES_KEPT = 3

/**
 * Writes in a row that may fail while setting files aside (or reading `current` before it is moved on). After
 * that the write goes on without the step that keeps failing, and says so in the log: losing the progress of the
 * whole session to a locked file is worse than losing that one copy.
 */
export const KEEP_TRIES = 3

/** A file that was there but could not be used, and why. */
export type PassedOver = { file: string; why: 'damaged' | 'invalid' | 'unreadable'; detail: string }

export type LoadOutcome =
  /** No save at all: a first start. */
  | { kind: 'none' }
  | { kind: 'loaded'; state: GameState; savedAtWallMs: number; from: string; passedOver: PassedOver[]; online: OnlineLink | null }
  /**
   * There are save files and none may be used: one is from a newer version of the game, or all are unreadable.
   * Nothing was changed, and nothing must be written until the player has decided.
   */
  | { kind: 'blocked'; reason: 'newerVersion' | 'unreadable'; passedOver: PassedOver[] }

/**
 * `replacing`: the game being saved replaces another one (an import), which is kept as `before-import`.
 * `replacingOnline`: the same for a game loaded from the online save; the old one is kept as `before-online-load`.
 */
export type WriteMode = 'normal' | 'replacing' | 'replacingOnline'

export interface SaveFile {
  /** Finds the newest save that can be used. Never throws and never writes. */
  load(): Promise<LoadOutcome>
  /**
   * Saves the game. Resolves with the save text when the main file holds it for certain; rejects otherwise,
   * and rejects without writing anything when the game would not load again from what it would write.
   * `online`: the online save the game descends from, kept in the file (null: never synced).
   */
  write(state: GameState, savedAtWallMs: number, mode?: WriteMode, online?: OnlineLink | null): Promise<string>
  /**
   * The player chose a new game after the last `load` was blocked by files that cannot be used: every one of them
   * (even one that would not open) is moved to a set-aside name of its own before the next write. Writes nothing.
   */
  newGameAfterBlock(): void
  /** The game an import replaced, if it is still there and can be used. */
  loadBeforeImport(): Promise<GameState | null>
  /** The newest save on the device that would load, as text, and when it was made. Reads only. */
  newestGood(): Promise<{ save: string; savedAtWallMs: number } | null>
  /** The text of the newest save file as it lies on the device, for the player to copy when it cannot be loaded. */
  rawText(): Promise<string | null>
}

type Judged =
  | { kind: 'missing' }
  | { kind: 'good'; state: GameState; savedAtWallMs: number; online: OnlineLink | null }
  | { kind: 'newer' }
  | { kind: 'bad'; why: PassedOver['why']; detail: string }

const messageOf = (thrown: unknown): string => (thrown instanceof Error ? thrown.message : String(thrown))

/** What loading would make of a file holding `text`: the one test both for loading and before writing. */
function judgeText(text: string, onRepairs?: (repairs: readonly string[]) => void): Judged {
  const opened = readEnvelope(text)
  if ('problem' in opened) return opened.problem === 'newer' ? { kind: 'newer' } : { kind: 'bad', why: 'damaged', detail: opened.detail }
  const parsed = parseSave(opened.envelope.save, undefined, getGameData())
  if ('state' in parsed && parsed.repairs !== undefined) onRepairs?.(parsed.repairs)
  if ('state' in parsed) return { kind: 'good', state: parsed.state, savedAtWallMs: opened.envelope.savedAtWallMs, online: opened.envelope.online }
  return parsed.error === 'newerVersion' ? { kind: 'newer' } : { kind: 'bad', why: 'invalid', detail: `${parsed.error}: ${parsed.detail}` }
}

/**
 * Reading and writing the save so that a write stopped at any point (the app killed, the disk full, a file cut
 * short) never costs more than the save being written. The storage is not trusted to do anything in one piece:
 * every text written is read back, and no step removes the only good copy.
 */
export function createSaveFile(storage: SaveStorage, appVersion: string, log: (line: string) => void = () => undefined): SaveFile {
  // True while `current` is known to hold a whole save: only then may it be moved on to `previous`.
  let mainGood = false
  // Files the next write moves out of the way, each to a set-aside name of its own, before it changes anything.
  // Always `current` when it was read and could not be loaded; every file passed over after `newGameAfterBlock`.
  let setAsideDue: string[] = []
  // The files the last load passed over when it was blocked by them: what a new game sets aside.
  let blockedBy: string[] = []
  // True when the game was loaded from an older file than `current`: whatever `current` holds now (it may be the
  // newer game, which only failed to open at the start) is copied aside before the first write moves it on.
  let copyMainDue = false
  // Files whose set-aside copies were already shifted on for the copy now being made (a retry must not shift again).
  const shifted = new Set<string>()
  // Writes in a row that failed before the new save was written: from `KEEP_TRIES` on, keeping steps give way.
  let keepFailures = 0
  // Saves since the backups were last shifted; null until the first save after a start.
  let sinceBackup: number | null = null

  async function judge(name: string): Promise<Judged> {
    let text: string | null
    try {
      text = await storage.read(name)
    } catch (thrown) {
      return { kind: 'bad', why: 'unreadable', detail: messageOf(thrown) }
    }
    if (text === null) return { kind: 'missing' }
    return judgeText(text, (repairs) => console.warn(`[save] ${name}: repaired while it was read: ${repairs.join('; ')}`))
  }

  /** Writes a file and reads it back: a write that was cut short without an error is caught here. */
  async function writeChecked(name: string, text: string): Promise<void> {
    await storage.write(name, text)
    if ((await storage.read(name)) !== text) throw new Error(`${name} did not read back as written`)
  }

  /**
   * After a write that stopped half-way (or a start from another file than `current`): makes `current` good
   * again from what is there. A `current.tmp` that loads is the newest save there is; it is copied, not moved, so it
   * stays the fallback until `current` has been read back.
   */
  async function finishEarlierWrite(): Promise<void> {
    const main = await judge(SAVE_FILES.current)
    if (main.kind === 'good') {
      mainGood = true
      return
    }
    if (main.kind === 'bad' && main.why === 'unreadable') throw new Error(`current could not be read: ${main.detail}`)
    // Whole, but not a game this version loads: kept, as a broken file found by `load` is, not written over.
    if (main.kind === 'newer' || (main.kind === 'bad' && main.why === 'invalid')) await setAside(SAVE_FILES.current)
    const newest = await storage.read(SAVE_FILES.temp)
    // Only a save that loads: a whole file the rules refuse would otherwise be moved on to `previous`.
    if (newest === null || judgeText(newest).kind !== 'good') return
    await writeChecked(SAVE_FILES.current, newest)
    mainGood = true
  }

  /**
   * Keeps `file` as `set-aside-1-<file>`, the others shifted on (the oldest beyond `SET_ASIDES_KEPT` dropped):
   * moved there, or, given `copy`, a copy of it written there.
   */
  async function setAside(file: string, copy?: string): Promise<void> {
    const slot = (n: number): string => `${SAVE_FILES.setAside}-${n}-${file}`
    if (!shifted.has(file)) {
      for (let n = SET_ASIDES_KEPT - 1; n >= 1; n--) await storage.move(slot(n), slot(n + 1))
      shifted.add(file)
    }
    if (copy === undefined) await storage.move(file, slot(1))
    else await writeChecked(slot(1), copy)
    shifted.delete(file)
  }

  /**
   * Before the new save is written: the files due to be set aside are set aside, `current` is copied aside after a
   * start from an older file, and an earlier write that stopped half-way is finished. A step that fails stops the
   * write, and stays due; when `giveWay`, it is logged and given up instead.
   */
  async function keepAndFinish(giveWay: boolean): Promise<void> {
    const attempt = async (what: string, step: () => Promise<void>, giveUp: () => void): Promise<void> => {
      try {
        await step()
      } catch (thrown) {
        if (!giveWay) throw thrown
        log(`could not ${what} (${messageOf(thrown)}); saved without it`)
        giveUp()
      }
    }
    while (setAsideDue.length > 0) {
      const file = setAsideDue[0] as string
      // Given up, the older copies stay shifted on: the next one of this file takes the free first place.
      await attempt(`set ${file} aside`, () => setAside(file), () => undefined)
      setAsideDue = setAsideDue.slice(1)
    }
    if (copyMainDue) {
      // A copy, not a move: `current` may be the newest whole save there is, and stays in its place.
      await attempt(
        'copy current aside',
        async () => {
          const main = await storage.read(SAVE_FILES.current)
          if (main !== null) await setAside(SAVE_FILES.current, main)
        },
        () => undefined
      )
      copyMainDue = false
    }
    // Given up, `current` is only written over: the new save is in `current.tmp` before that, so nothing newer is lost.
    if (!mainGood) await attempt('read current before saving', finishEarlierWrite, () => (mainGood = false))
  }

  async function shiftBackups(): Promise<void> {
    const [first, second, third] = SAVE_FILES.backups
    await storage.move(second, third)
    await storage.move(first, second)
    await storage.move(SAVE_FILES.previous, first)
  }

  return {
    async load() {
      const passedOver: PassedOver[] = []
      mainGood = false
      setAsideDue = []
      blockedBy = []
      copyMainDue = false
      // A whole temporary file the rules refuse is a save, not a write cut short: a new game sets it aside too.
      let tempInvalid = false
      for (const file of LOAD_ORDER) {
        const judged = await judge(file)
        if (judged.kind === 'missing') continue
        if (judged.kind === 'newer') return { kind: 'blocked', reason: 'newerVersion', passedOver }
        if (judged.kind === 'good') {
          mainGood = file === SAVE_FILES.current
          // A whole temp the rules refused, passed over for an older file: it is the newest game there was, and the
          // first write would overwrite it. Set aside like `current` (a cut-off one is only a write that never finished).
          // Not when `current` is set aside with the very same text: that copy already keeps it (if that set-aside
          // gives way after `KEEP_TRIES`, this text is lost with it: the same trade-off, for a game the rules refuse).
          if (tempInvalid && file !== SAVE_FILES.current && file !== SAVE_FILES.temp) {
            const same = setAsideDue.includes(SAVE_FILES.current) && (await storage.read(SAVE_FILES.temp).catch(() => null)) === (await storage.read(SAVE_FILES.current).catch(() => undefined))
            if (!same) setAsideDue = [...new Set([...setAsideDue, SAVE_FILES.temp])]
          }
          copyMainDue = file !== SAVE_FILES.current && file !== SAVE_FILES.temp
          return { kind: 'loaded', state: judged.state, savedAtWallMs: judged.savedAtWallMs, from: file, passedOver, online: judged.online }
        }
        // Set aside only what was read and found broken; a file that would not open may be fine the next time.
        if (file === SAVE_FILES.current && judged.why !== 'unreadable') setAsideDue = [SAVE_FILES.current]
        // A cut-off temporary file is only a write that never finished; it is no save that was lost.
        if (file === SAVE_FILES.temp) tempInvalid = judged.why === 'invalid'
        else passedOver.push({ file, why: judged.why, detail: judged.detail })
      }
      if (passedOver.length === 0) return { kind: 'none' }
      blockedBy = passedOver.map((passed) => passed.file)
      if (tempInvalid) blockedBy.push(SAVE_FILES.temp)
      return { kind: 'blocked', reason: 'unreadable', passedOver }
    },

    async write(state, savedAtWallMs, mode = 'normal', online = null) {
      const save = serializeSave(state)
      const text = wrapSave(save, savedAtWallMs, appVersion, online)
      // A game that would not load again (a NaN or a missing field, from a bug in the game) is never written: one
      // such save would push a good copy out, and every later one the next. The save fails instead; nothing changed.
      const check = judgeText(text)
      if (check.kind !== 'good') {
        throw new Error(`${UNLOADABLE_SAVE}, so nothing was written: ${check.kind === 'bad' ? check.detail : check.kind}`)
      }

      try {
        await keepAndFinish(keepFailures >= KEEP_TRIES)
        keepFailures = 0
      } catch (thrown) {
        keepFailures++
        throw thrown
      }

      // 1. The new save goes to the temporary file. `current` is untouched, so stopping here costs nothing.
      await writeChecked(SAVE_FILES.temp, text)
      // 2. The old save moves on. From here `current` is in question; the temporary file is the newest save.
      if (mainGood) {
        mainGood = false
        if (mode === 'replacing' || mode === 'replacingOnline') {
          await storage.move(SAVE_FILES.current, mode === 'replacing' ? SAVE_FILES.beforeImport : SAVE_FILES.beforeOnlineLoad)
        } else {
          if (sinceBackup === null || sinceBackup >= SAVES_PER_BACKUP) {
            await shiftBackups()
            sinceBackup = 0
          }
          await storage.move(SAVE_FILES.current, SAVE_FILES.previous)
        }
      }
      // 3. The new save goes to `current`, and only when it reads back whole is the save done.
      await writeChecked(SAVE_FILES.current, text)
      mainGood = true
      sinceBackup = (sinceBackup ?? 0) + 1
      return save
    },

    newGameAfterBlock() {
      setAsideDue = [...new Set([...setAsideDue, ...blockedBy])]
      blockedBy = []
    },

    async loadBeforeImport() {
      const judged = await judge(SAVE_FILES.beforeImport)
      return judged.kind === 'good' ? judged.state : null
    },

    async newestGood() {
      for (const file of LOAD_ORDER) {
        const text = await storage.read(file).catch(() => null)
        const opened = text === null ? null : readEnvelope(text)
        if (text === null || opened === null || 'problem' in opened || judgeText(text).kind !== 'good') continue
        return { save: opened.envelope.save, savedAtWallMs: opened.envelope.savedAtWallMs }
      }
      return null
    },

    async rawText() {
      for (const file of LOAD_ORDER) {
        const text = await storage.read(file).catch(() => null)
        if (text !== null) return text
      }
      return null
    }
  }
}
