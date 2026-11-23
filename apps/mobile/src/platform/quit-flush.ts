/**
 * What the exe does when it is about to quit (the shell waits at most 3 s for it): first the local save, then
 * every step added with `addQuitFlush` (online save, stage 7 Task 5, adds its upload here), one after the other.
 * A step that fails or throws never stops the ones after it, and the flush itself never rejects.
 */
export type FlushStep = () => Promise<unknown>

const extraSteps: FlushStep[] = []
let quitting = false

/**
 * True once the quit flush has started: the window is about to close, so the save it made is the last one. Saves
 * the page would start after it (the page hidden as the window goes) would be cut off half-written by the exit.
 */
export function isQuitting(): boolean {
  return quitting
}

/** Adds a step to run on quit, after the local save. Returns a function that takes it out again. */
export function addQuitFlush(step: FlushStep): () => void {
  extraSteps.push(step)
  return () => {
    const at = extraSteps.indexOf(step)
    if (at >= 0) extraSteps.splice(at, 1)
  }
}

/** The flush handed to the shell: `saveLocal` first, then the added steps (those present when it runs). */
export function createQuitFlush(saveLocal: FlushStep, steps: readonly FlushStep[] = extraSteps): () => Promise<void> {
  return async () => {
    quitting = true
    for (const step of [saveLocal, ...steps]) {
      try {
        await step()
      } catch {
        // Quitting goes on: a failed step must not keep the window open or skip the steps after it.
      }
    }
  }
}
