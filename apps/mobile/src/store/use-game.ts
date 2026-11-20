import type { Character, CharacterId, Party, PartyId } from '@ro-idle/game-core'
import { useStore } from 'zustand'
import { getGameData } from '../data/game-data.ts'
import type { FeedEntry } from './feed.ts'
import { createGameStore, type GameStore } from './game-store.ts'

/**
 * The app's one store. It starts as a new, empty game seeded from the wall clock; loading a save (Task 10)
 * swaps the state in with `replaceState`. Code outside React (the loop, the save) uses this directly.
 */
export const gameStore = createGameStore(getGameData(), Date.now())

/**
 * Reads one slice of the store; the component re-renders only when that slice is a different object or value.
 * The engine hands back the same object for every character, party and list that did not change, so choose
 * the smallest slice that will do (`(s) => s.state.account.zeny`, not `(s) => s.state`), and do not build a new
 * object or array inside the selector.
 */
export function useGame<T>(selector: (store: GameStore) => T): T {
  return useStore(gameStore, selector)
}

/** One character; re-renders only when that character changes. */
export const useCharacter = (id: CharacterId): Character | undefined => useGame((store) => store.state.characters[id])

/** One party; re-renders only when that party changes. */
export const useParty = (id: PartyId): Party | undefined => useGame((store) => store.state.parties[id])

/** The party whose fight is on screen, if the account has one. */
export const useWatchedParty = (): Party | undefined =>
  useGame((store) => (store.watchPartyId === null ? undefined : store.state.parties[store.watchPartyId]))

/** The watched party's newest events, oldest first; re-renders when an event arrives. */
export const useFeed = (): readonly FeedEntry[] => useGame((store) => store.feed)

/** Sends a command. Returns why it was refused, or null. Needs no hook: actions are not state. */
export const dispatch: GameStore['dispatch'] = (command) => gameStore.getState().dispatch(command)
