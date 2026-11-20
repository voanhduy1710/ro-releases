import type { PartyId } from '@ro-idle/game-core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useFeed, useGame } from '../../store/use-game.ts'
import { makeSceneContext } from './scene-context.ts'
import { type Scene, dropNumber, emptyScene, nextWakeMs, pruneScene, syncScene } from './scene-model.ts'

/**
 * The scene of the watched party, kept up to date from the event feed. Re-renders when an event changes it, and
 * again when something in it ends by itself (a swing, a death animation), because nothing else would tell the
 * screen to go back to the resting pose; `wakes` counts those, for whatever is memoised on the scene. `drop` is for a damage number that has faded out.
 */
export function useScene(partyId: PartyId | null): { scene: Scene; wakes: number; drop: (numberId: number) => void } {
  const data = useGame((store) => store.data)
  const feed = useFeed()
  const context = useMemo(() => makeSceneContext(data, () => gameStore.getState().state), [data])
  const [scene, setScene] = useState<Scene>(() => emptyScene(partyId))
  const [wakes, setWakes] = useState(0)

  useEffect(() => {
    const encounter = partyId === null ? null : (gameStore.getState().state.parties[partyId]?.encounter ?? null)
    setScene((old) => syncScene(old, feed, partyId, encounter, context, spriteNowMs()))
  }, [feed, partyId, context])

  useEffect(() => {
    const nowMs = spriteNowMs()
    const wake = nextWakeMs(scene, nowMs)
    if (wake === null) return undefined
    const timer = setTimeout(() => {
      setScene((old) => pruneScene(old, spriteNowMs()))
      setWakes((count) => count + 1)
    }, Math.max(0, wake - nowMs) + 1)
    return () => clearTimeout(timer)
  }, [scene, wakes])

  const drop = useCallback((numberId: number) => setScene((old) => dropNumber(old, numberId)), [])
  return { scene, wakes, drop }
}
