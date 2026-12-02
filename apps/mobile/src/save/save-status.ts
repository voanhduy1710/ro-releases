import { createStore, type StoreApi } from 'zustand/vanilla'

/**
 * What the screens show about the save.
 * - `loading`: the save is being read; nothing is saved yet (a new, empty game must not replace it).
 * - `ready`: a game is running and is being saved.
 * - `blocked`: there are save files and none may be used (see `blocked`). Nothing runs and nothing is written
 *   until the player has decided.
 */
export interface SaveStatus {
  /** A local reset is keeping the old game and writing its replacement; gameplay waits. */
  resetting: boolean
  phase: 'loading' | 'ready' | 'blocked'
  /** Why the start is blocked: a save from a newer version of the game, or files that cannot be read. */
  blocked: 'newerVersion' | 'unreadable' | null
  /** Wall-clock time of the last save that worked, or of the save that was loaded. */
  lastSavedAtWallMs: number | null
  /** Why the last save failed; null once a save has worked again. */
  lastProblem: string | null
  /** Set when the game was loaded from a backup: which one and why, until the player has read it. */
  loadNotice: string | null
  /** True while the game an import replaced can still be brought back. */
  canUndoImport: boolean
}

/** A status at the start of the app: the save has not been read yet. */
export function createSaveStatus(): StoreApi<SaveStatus> {
  return createStore<SaveStatus>()(() => ({
    resetting: false,
    phase: 'loading',
    blocked: null,
    lastSavedAtWallMs: null,
    lastProblem: null,
    loadNotice: null,
    canUndoImport: false
  }))
}

/** The app's one save status. */
export const saveStatus = createSaveStatus()
