import type { GameState } from '@ro-idle/game-core'
import type { OnlineLink } from './envelope.ts'
import type { WriteMode } from './save-file.ts'

/** Wall-clock time between two automatic saves while the app is in front (contract A7). */
export const AUTOSAVE_INTERVAL_MS = 60_000

export type SaveResult =
  | { kind: 'saved'; atWallMs: number; text: string }
  /** The game is the very one last saved: there is nothing to write. */
  | { kind: 'unchanged' }
  /** Saving is not allowed right now; `why` is for the screen. */
  | { kind: 'notNow'; why: string }
  | { kind: 'failed'; message: string }

export interface SaverDeps {
  /**
   * Writes the save; rejects when it is not safely on the device. `online` is given only by a replacement that
   * brings its own online link (a game loaded online: its link; an import: none); otherwise it is left out.
   */
  write(state: GameState, savedAtWallMs: number, mode: WriteMode, online?: OnlineLink | null): Promise<string>
  getState(): GameState
  /** A reason not to save now (the save is still loading, time away is being made up), or null. */
  heldBy(): string | null
  /** The wall clock. */
  nowMs(): number
  setTimer(callback: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
  /** Told about every write that was tried, for the "last saved" line. */
  onResult(result: SaveResult): void
}

/**
 * How a replacement is written: the mode (default `replacing`, an import), the online link it carries (left out:
 * the device's current one), and the wall-clock time to stamp it with (left out: now).
 */
export type ReplaceOptions = { mode?: Exclude<WriteMode, 'normal'>; online?: OnlineLink | null; savedAtWallMs?: number }

export interface Saver {
  /**
   * Saves the game as it is when the write starts. Only one write runs at a time: a call during a write waits
   * for it and then makes one more write, shared by every call that came in meanwhile. `force` writes even
   * when the game has not changed since the last save (the "Save now" button). Never rejects.
   */
  saveNow(options?: { force?: boolean }): Promise<SaveResult>
  /**
   * Saves `state` in place of the game on the device (an import). Only when it is safely written is `swapIn`
   * called, to put it in place of the game being played; when the write fails nothing has been replaced.
   */
  replaceWith(state: GameState, swapIn: () => void, options?: ReplaceOptions): Promise<SaveResult>
  /** The app is in front: the automatic save runs from now on. */
  foreground(): void
  /** The app left the front: the automatic save stops, and the game is saved once more at once. */
  background(): Promise<SaveResult>
  /** This state is what the device holds (it was just loaded): it need not be written again. */
  noteSaved(state: GameState): void
}

/**
 * When the game is saved. A save carries the wall-clock time of its writing, and on the next start the time
 * since then is made up as time away; so a save must never be written while the game is behind the clock
 * (`heldBy`), and a loaded game is not written back before it has been played on (`noteSaved`).
 */
export function createSaver(deps: SaverDeps): Saver {
  let lastSaved: GameState | null = null
  let running: Promise<SaveResult> | null = null
  let waiting: Promise<SaveResult> | null = null
  let waitingForced = false
  let timer: unknown = null
  let inFront = false

  const stopTimer = (): void => {
    if (timer !== null) deps.clearTimer(timer)
    timer = null
  }
  /** The next automatic save comes a full interval after the last write of any kind. */
  const restartTimer = (): void => {
    stopTimer()
    if (!inFront) return
    timer = deps.setTimer(() => {
      timer = null
      void saver.saveNow().then((result) => {
        // A write restarts the timer by itself; a save that was not due must not end the automatic saves.
        if (result.kind !== 'saved' && result.kind !== 'failed') restartTimer()
      })
    }, AUTOSAVE_INTERVAL_MS)
  }

  /** One write. `replacement` is a game to save in place of the one being played, with what to do once it is safe. */
  async function writeOnce(force: boolean, replacement?: { state: GameState; swapIn(): void; options?: ReplaceOptions }): Promise<SaveResult> {
    const held = replacement === undefined ? deps.heldBy() : null
    if (held !== null) return { kind: 'notNow', why: held }
    const saving = replacement?.state ?? deps.getState()
    if (!force && saving === lastSaved) return { kind: 'unchanged' }
    const atWallMs = replacement?.options?.savedAtWallMs ?? deps.nowMs()
    let result: SaveResult
    try {
      const text =
        replacement === undefined
          ? await deps.write(saving, atWallMs, 'normal')
          : replacement.options?.online === undefined
            ? await deps.write(saving, atWallMs, replacement.options?.mode ?? 'replacing')
            : await deps.write(saving, atWallMs, replacement.options.mode ?? 'replacing', replacement.options.online)
      lastSaved = saving
      // Before anything else runs: a write waiting behind this one must find the new game, not the old one.
      replacement?.swapIn()
      result = { kind: 'saved', atWallMs, text }
    } catch (thrown) {
      result = { kind: 'failed', message: thrown instanceof Error ? thrown.message : String(thrown) }
    }
    deps.onResult(result)
    restartTimer()
    return result
  }

  /** Runs `write` now, or right after the write under way. */
  function inTurn(write: () => Promise<SaveResult>): Promise<SaveResult> {
    const done = (running ?? Promise.resolve()).then(write).finally(() => {
      if (running === done) running = null
    })
    running = done
    return done
  }

  const saver: Saver = {
    saveNow(options = {}) {
      const force = options.force === true
      if (running === null) return inTurn(() => writeOnce(force))
      // One write is under way. At most one more waits behind it, and it takes the game as it is when it starts.
      waitingForced ||= force
      waiting ??= inTurn(() => {
        const forced = waitingForced
        waiting = null
        waitingForced = false
        return writeOnce(forced)
      })
      return waiting
    },

    replaceWith(state, swapIn, options) {
      return inTurn(() => writeOnce(true, options === undefined ? { state, swapIn } : { state, swapIn, options }))
    },

    foreground() {
      if (inFront) return
      inFront = true
      restartTimer()
    },

    background() {
      inFront = false
      stopTimer()
      return saver.saveNow()
    },

    noteSaved(state) {
      lastSaved = state
    }
  }
  return saver
}
