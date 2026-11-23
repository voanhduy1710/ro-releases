import { useMemo } from 'react'
import { computeDerived, type Character, type Derived, type GameState } from '@ro-idle/game-core'
import { gameStore, useGame } from '../../store/use-game.ts'

/**
 * The character's worked-out numbers. They are not saved, so they are made here, again only when the character or
 * the storage (where its worn pieces live) is a different object.
 */
export function useDerived(character: Character): Derived {
  const data = useGame((store) => store.data)
  const storage = useGame((store) => store.state.account.storage)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `storage` stands for the part of the state the numbers read.
  return useMemo(() => computeDerived(character, gameStore.getState().state, data), [character, storage, data])
}

/**
 * The game state for the engine's read functions, which want the whole of it. The screen is redrawn only when the
 * parts they read (the storage, the characters, the unlocked arrows) change, not on every tick of the clock.
 */
export function useStateView(): GameState {
  useGame((store) => store.state.account.storage)
  useGame((store) => store.state.account.unlockedArrows)
  useGame((store) => store.state.characters)
  return gameStore.getState().state
}
