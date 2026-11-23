import { useEffect } from 'react'
import { AppState } from 'react-native'
import { makeUpGap } from './away.ts'
import { createGameLoop } from './game-loop.ts'
import { createLoopStats } from './loop-stats.ts'
import { gameStore } from './use-game.ts'
import { saveStatus } from '../save/save-status.ts'

/** Frames, engine time and events of the running loop, for the debug line. */
export const loopStats = createLoopStats(performance.now())

/** One frame's step, timed for the debug line. */
function timedStep(realDtMs: number): void {
  const store = gameStore.getState()
  const eventsBefore = store.eventCount
  const startedAt = performance.now()
  store.step(realDtMs)
  loopStats.frame(performance.now() - startedAt, gameStore.getState().eventCount - eventsBefore)
}

/**
 * The app's loop: the real clock, the display's frames and the one store. The wall clock is `Date.now`, which
 * keeps counting while the phone sleeps; the loop copes with it being set back.
 */
const appLoop = createGameLoop({
  nowMs: () => Date.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  step: timedStep,
  makeUpGap: (gapMs) =>
    makeUpGap(gapMs, {
      step: timedStep,
      // Stage 4 Task 7: the same state as `skip`, plus the summary the away dialog shows.
      skip: (gameMs) => gameStore.getState().catchUpSkip(gameMs),
      beginSummary: () => gameStore.getState().beginAwaySummary(),
      clearFeed: () => gameStore.getState().clearFeed(),
      setAway: (away) => gameStore.getState().setAway(away),
      nowMs: () => performance.now(),
      pause: () => new Promise((resume) => setTimeout(resume, 0))
    })
})

/** Hands the loop the time a loaded save has been lying there: it is made up like any other time away. */
export function oweGameTime(gapMs: number): void {
  appLoop.owe(gapMs)
}

/**
 * Runs the game while the app is in front, and stops it in the background (on the web: while the tab is hidden).
 * Coming back, the first frame sees the time away as one gap and makes it up. Used once, by the root layout.
 */
export function useGameLoop(): void {
  useEffect(() => {
    const follow = (status: string | null | undefined): void => {
      // Android does not always know the state at launch (null or `unknown`): only a clear "not in front" stops the game.
      if (saveStatus.getState().phase !== 'ready' || status === 'background' || status === 'inactive') appLoop.stop()
      else appLoop.start()
    }
    follow(AppState.currentState)
    const subscription = AppState.addEventListener('change', follow)
    const unsubscribe = saveStatus.subscribe(() => follow(AppState.currentState))
    return () => {
      subscription.remove()
      unsubscribe()
      appLoop.stop()
    }
  }, [])
}
