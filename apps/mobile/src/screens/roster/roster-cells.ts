import { creationProblem, tuning, type GameData, type GameState } from '@ro-idle/game-core'
import { characterIds, characterLine } from '../party/party-rows.ts'

/**
 * Stage 4 Task 9, the pure half of the roster: `tuning.maxSlots` cells - the characters, then the open slots, then
 * the locked ones. Only the first locked cell can be bought (the account buys slots one at a time).
 */
export type RosterCell =
  | { kind: 'character'; key: string; characterId: string; name: string; line: string; party: string | null; job: string; gender: 'Male' | 'Female'; hairStyle: number }
  | { kind: 'open'; key: string }
  | { kind: 'locked'; key: string; price: number; buyable: boolean }

export function rosterCells(state: GameState, data: GameData): RosterCell[] {
  const cells: RosterCell[] = []
  for (const id of characterIds(state)) {
    const character = state.characters[id]
    if (character === undefined) continue
    cells.push({
      kind: 'character',
      key: id,
      characterId: id,
      name: character.name,
      line: characterLine(character, data),
      party: character.partyId === null ? null : (state.parties[character.partyId]?.name ?? null),
      job: character.job,
      gender: character.gender,
      hairStyle: character.hair.style
    })
  }
  const slots = state.account.slots
  for (let at = cells.length; at < slots; at++) cells.push({ kind: 'open', key: `open-${at}` })
  const firstLocked = cells.length
  for (let at = firstLocked; at < tuning.maxSlots; at++) {
    cells.push({ kind: 'locked', key: `locked-${at}`, price: tuning.slotPriceZeny, buyable: at === firstLocked })
  }
  return cells
}

/** "1,000,000 z". */
export function priceText(zeny: number): string {
  return `${zeny.toLocaleString('en-US')} z`
}

/** Whether the typed text confirms deleting the character: its name, exactly (spaces at the ends do not count). */
export function deleteConfirmed(typed: string, name: string): boolean {
  return typed.trim() === name
}

/**
 * Why "+ New" is closed, as one short tile line ("Needs base Lv 30"); the full sentence from `creationProblem` is the
 * tile's label. Null when a character can be made.
 */
export function shortCreationProblem(state: Pick<GameState, 'characters' | 'account'>): string | null {
  const problem = creationProblem(state)
  if (problem === null) return null
  return Object.keys(state.characters).length >= state.account.slots ? 'Slots full' : `Needs base Lv ${tuning.extraCharacterBaseLevel}`
}
