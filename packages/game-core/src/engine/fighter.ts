import type { Stats } from '@ro-idle/game-data'
import { toCombatant } from '../combat/combatant.ts'
import type { GameData } from '../data/game-data.ts'
import { computeDerived } from '../derive/derived.ts'
import type { Character, Combatant, EquipmentPiece, GameState } from '../state/types.ts'

/**
 * What a remembered fighter was worked out from. Everything a character's fighting numbers depend on is here:
 * job, levels, raised stats, skills, what is worn and the pieces themselves (refine, cards). Exp, HP, SP and
 * everything else about the character may change without the numbers changing.
 */
type Remembered = {
  data: GameData
  id: string
  job: string
  baseLevel: number
  jobLevel: number
  skills: Character['skills']
  equipment: Character['equipment']
  pieces: (EquipmentPiece | undefined)[]
  fighter: Combatant
}

/**
 * Working out a character's stats from its gear is the slowest step of the rules, and a party fights thousands
 * of times between changes of gear. So the last answer is remembered per character, here and not in the game
 * state (it can always be worked out again). The key is the character's `stats` object: every change to a
 * character makes new objects only for the parts that changed, so the same `stats`, `skills` and `equipment`
 * objects mean the same contents.
 */
const remembered = new WeakMap<Stats, Remembered>()

function stillTrue(entry: Remembered, character: Character, state: GameState, data: GameData): boolean {
  if (
    entry.data !== data ||
    entry.id !== character.id ||
    entry.job !== character.job ||
    entry.baseLevel !== character.baseLevel ||
    entry.jobLevel !== character.jobLevel ||
    entry.skills !== character.skills ||
    entry.equipment !== character.equipment
  ) {
    return false
  }
  let i = 0
  for (const slot in character.equipment) {
    const pieceId = character.equipment[slot as keyof Character['equipment']]
    if (entry.pieces[i++] !== (pieceId === undefined ? undefined : state.account.storage.pieces[pieceId])) return false
  }
  return true
}

function wornPieceObjects(character: Character, state: GameState): (EquipmentPiece | undefined)[] {
  const pieces: (EquipmentPiece | undefined)[] = []
  for (const slot in character.equipment) {
    const pieceId = character.equipment[slot as keyof Character['equipment']]
    pieces.push(pieceId === undefined ? undefined : state.account.storage.pieces[pieceId])
  }
  return pieces
}

/**
 * The character as a fighter, with the HP and SP it has now. Exactly `toCombatant(character,
 * computeDerived(character, state, data))`, only faster when asked again for an unchanged character.
 * The result may be shared with earlier answers: do not change it (`startEncounter` copies its fighters).
 */
export function playerFighter(character: Character, state: GameState, data: GameData): Combatant {
  let entry = remembered.get(character.stats)
  if (entry === undefined || !stillTrue(entry, character, state, data)) {
    entry = {
      data,
      id: character.id,
      job: character.job,
      baseLevel: character.baseLevel,
      jobLevel: character.jobLevel,
      skills: character.skills,
      equipment: character.equipment,
      pieces: wornPieceObjects(character, state),
      fighter: toCombatant(character, computeDerived(character, state, data))
    }
    remembered.set(character.stats, entry)
  }
  const fighter = entry.fighter
  if (fighter.hp === character.hp && fighter.sp === character.sp) return fighter
  return { ...fighter, hp: character.hp, sp: character.sp }
}
