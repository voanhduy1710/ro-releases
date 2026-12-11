import type { CueName } from '../data/asset-lookup.ts'

/** Plays the sound cues; one reusable player per cue. Nothing here throws: a missing file is silence. */
export interface CuePlayer {
  /** Plays `cue` from the start at `volume` (0 to 1). */
  play(cue: CueName, volume: number): void
  /** Lets go of every player. */
  release(): void
}
