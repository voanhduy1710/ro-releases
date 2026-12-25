import type { GameData } from '../data/game-data.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { characterOf, refuse, unknownCharacter } from '../engine/command-kit.ts'
import { openDraft, storeItem, takeZeny } from '../engine/draft.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { putPartyWithout } from './party-admin.ts'
import { ownerOfPet, petOutWith } from '../companions/fields.ts'
import { dropTameOrders, putPetInEgg } from '../companions/pets.ts'

/** The character slots of the account: buying them, and freeing one by deleting a character. */

export function buySlot(state: GameState): CommandResult {
  const { slots, zeny } = state.account
  if (slots >= tuning.maxSlots) {
    return refuse(state, { kind: 'slotLimit', slots, max: tuning.maxSlots, message: `The account already has the most slots, ${tuning.maxSlots}.` })
  }
  if (zeny < tuning.slotPriceZeny) {
    return refuse(state, {
      kind: 'notEnoughZeny',
      need: tuning.slotPriceZeny,
      have: zeny,
      message: `A slot costs ${tuning.slotPriceZeny} zeny; the purse holds ${zeny}.`
    })
  }
  const draft = openDraft(state)
  takeZeny(draft, tuning.slotPriceZeny)
  draft.state.account = { ...draft.state.account, slots: slots + 1 }
  return { state: draft.state, error: null }
}

/**
 * Deletes a character, freeing its slot. What it carries goes to the shared storage (worn pieces live there
 * already). Its companions (stage 6): a taming order it made is dropped and the reserved taming item goes back to
 * the storage; the pet it had out stays with the account, back in its egg as `assignPet(…, null)` leaves it; its
 * homunculus and its mercenary (with the mercenary's order and loyalty) go with it.
 */
export function deleteCharacter(state: GameState, data: GameData, command: Extract<Command, { kind: 'deleteCharacter' }>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)

  const draft = openDraft(state)
  // Worn pieces already live in the shared storage; dropping the character is all it takes to unequip them.
  for (const [itemId, amount] of Object.entries(character.carried)) {
    if (amount > 0) storeItem(draft, data, Number(itemId), amount)
  }
  dropTameOrders(draft, data, (order) => order.characterId === character.id)
  const pet = petOutWith(character, state)
  if (pet !== null && ownerOfPet(state, pet.id)?.id === character.id) putPetInEgg(draft, pet)
  const party = character.partyId === null ? undefined : state.parties[character.partyId]
  if (party !== undefined) putPartyWithout(draft, data, party, character.id)
  draft.state.characters = { ...draft.state.characters }
  delete draft.state.characters[character.id]
  return { state: draft.state, error: null }
}
