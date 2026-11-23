import { invalid, refuse } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import { openDraft, putParty } from './draft.ts'
import type { GameState } from '../state/types.ts'

/** How a party travels (stage 4 Task 10). */
export function setPartyOptions(state: GameState, command: Extract<Command, { kind: 'setPartyOptions' }>): CommandResult {
  const partyId = command.partyId
  const party = typeof partyId === 'string' && Object.hasOwn(state.parties, partyId) ? state.parties[partyId] : undefined
  if (party === undefined) {
    return refuse(state, { kind: 'unknownParty', partyId: String(partyId), message: `There is no party ${String(partyId)}.` })
  }
  if (typeof command.useKafra !== 'boolean') return invalid(state, 'useKafra', 'Use Kafra is on or off.')
  if (party.useKafra === command.useKafra) return { state, error: null }
  const draft = openDraft(state)
  putParty(draft, { ...party, useKafra: command.useKafra })
  return { state: draft.state, error: null }
}
