import type { CommandError } from '@ro-idle/game-core'
import type { Stats } from '@ro-idle/game-data'
import type { StoreApi } from 'zustand/vanilla'
import type { Gender } from '../../data/asset-lookup.ts'
import type { GameStore } from '../../store/game-store.ts'
import { createCommand, routeAfterCreate } from './create-form.ts'

export type CreateOutcome = { ok: true; route: string } | { ok: false; error: CommandError }

/**
 * Sends the creation command. On success the new character's party becomes the watched one and the result says
 * which tab to open (`from: 'character'`: the Character tab on the new character); if the engine refuses, nothing changed and the refusal comes back as it was worded.
 */
export function submitCharacter(
  store: StoreApi<GameStore>,
  typedName: string,
  gender: Gender,
  hairStyle: number,
  hairColor?: number,
  stats?: Stats,
  from?: string
): CreateOutcome {
  const { dispatch, watch } = store.getState()
  const newId = `c${store.getState().state.nextIds.character}`
  const error = dispatch(createCommand(typedName, gender, hairStyle, hairColor, stats))
  if (error !== null) return { ok: false, error }
  const party = store.getState().state.characters[newId]?.partyId
  const made = party === null || party === undefined ? undefined : store.getState().state.parties[party]
  const opened = { from, characterId: newId, at: String(Date.now()) }
  if (made === undefined) return { ok: true, route: routeAfterCreate(null, opened) }
  watch(made.id)
  return { ok: true, route: routeAfterCreate(made.targetMap, opened) }
}
