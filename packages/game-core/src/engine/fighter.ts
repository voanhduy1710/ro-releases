import type { Stats } from '@ro-idle/game-data'
import { toCombatant } from '../combat/combatant.ts'
import type { GameData } from '../data/game-data.ts'
import { computeDerived } from '../derive/derived.ts'
import type { Derived } from '../derive/derived.ts'
import { weightState } from '../derive/weight.ts'
import type { WeightState } from '../derive/weight.ts'
import type { Character, Combatant, EquipmentPiece, GameState } from '../state/types.ts'
import { petBonusKey } from '../companions/pet-bonus.ts'

/**
 * What a remembered fighter was worked out from. Everything a character's fighting numbers depend on is here:
 * job, levels, raised stats, skills, what is worn and the pieces themselves (refine, cards), the ammunition in
 * use, the timed buffs, and the pet whose script bonuses it gets with the band of that pet's intimacy (stage 6
 * Task 4b: which pet is out, its monster, its accessory with `tuning.petBonusNeedsAccessory`, and whether its
 * intimacy is past a value its script tests). Exp, HP, SP and everything else about the character may change without the numbers
 * changing. What is carried only changes the weight, which is kept apart so that drinking a potion does not
 * make everything be worked out again.
 */
type Remembered = {
  data: GameData
  id: string
  job: string
  baseLevel: number
  jobLevel: number
  skills: Character['skills']
  equipment: Character['equipment']
  ammo: Character['ammo']
  statuses: Character['statuses']
  pieces: (EquipmentPiece | undefined)[]
  /** The pet whose script bonuses the character gets (-1: none) and the band of its intimacy (`petBonusKey`). */
  petMobId: number
  petBand: number
  derived: Derived
  carried: Character['carried']
  weight: WeightState
  fighter: Combatant
}

/**
 * Working out a character's stats from its gear is the slowest step of the rules, and a party fights thousands
 * of times between changes of gear. So the last answer is remembered per character, here and not in the game
 * state (it can always be worked out again). The key is the character's `stats` object: every change to a
 * character makes new objects only for the parts that changed, so the same `stats`, `skills`, `equipment` and
 * `statuses` objects mean the same contents.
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
    entry.equipment !== character.equipment ||
    entry.ammo !== character.ammo ||
    entry.statuses !== character.statuses
  ) {
    return false
  }
  let i = 0
  for (const slot in character.equipment) {
    const pieceId = character.equipment[slot as keyof Character['equipment']]
    if (entry.pieces[i++] !== (pieceId === undefined ? undefined : state.account.storage.pieces[pieceId])) return false
  }
  const pet = petBonusKey(character, state, data)
  return entry.petMobId === pet.mobId && entry.petBand === pet.band
}

function wornPieceObjects(character: Character, state: GameState): (EquipmentPiece | undefined)[] {
  const pieces: (EquipmentPiece | undefined)[] = []
  for (const slot in character.equipment) {
    const pieceId = character.equipment[slot as keyof Character['equipment']]
    pieces.push(pieceId === undefined ? undefined : state.account.storage.pieces[pieceId])
  }
  return pieces
}

/** Weight of the consumables carried, in the tenths `Item.weight` uses (the carried part of `weightCarried`). */
function carriedWeight(character: Character, data: GameData): number {
  let weight = 0
  for (const itemId in character.carried) {
    weight += (data.item(Number(itemId))?.weight ?? 0) * Math.max(character.carried[itemId] ?? 0, 0)
  }
  return weight
}

function entryFor(character: Character, state: GameState, data: GameData): Remembered {
  let entry = remembered.get(character.stats)
  if (entry === undefined || !stillTrue(entry, character, state, data)) {
    const derived = computeDerived(character, state, data)
    const pet = petBonusKey(character, state, data)
    entry = {
      data,
      id: character.id,
      job: character.job,
      baseLevel: character.baseLevel,
      jobLevel: character.jobLevel,
      skills: character.skills,
      equipment: character.equipment,
      ammo: character.ammo,
      statuses: character.statuses,
      pieces: wornPieceObjects(character, state),
      petMobId: pet.mobId,
      petBand: pet.band,
      derived,
      carried: character.carried,
      weight: weightState(derived),
      fighter: toCombatant(character, derived)
    }
    remembered.set(character.stats, entry)
  } else if (entry.carried !== character.carried) {
    // Only the load changed: the weight is the worn gear's (what is left of the old total) plus the new load.
    const wornWeight = entry.derived.weightCarried - carriedWeight({ ...character, carried: entry.carried }, data)
    const derived = { ...entry.derived, weightCarried: wornWeight + carriedWeight(character, data) }
    const weight = weightState(derived)
    const crossedLimit = (weight === 'over90') !== (entry.weight === 'over90')
    entry.derived = derived
    entry.carried = character.carried
    entry.weight = weight
    if (crossedLimit) entry.fighter = toCombatant(character, derived)
  }
  return entry
}

/**
 * The character as a fighter, with the HP and SP it has now. Exactly `toCombatant(character,
 * computeDerived(character, state, data))`, only faster when asked again for an unchanged character.
 * The result may be shared with earlier answers: do not change it (`startEncounter` copies its fighters).
 */
export function playerFighter(character: Character, state: GameState, data: GameData): Combatant {
  const entry = entryFor(character, state, data)
  if (entry.fighter.hp !== character.hp || entry.fighter.sp !== character.sp) {
    // A new object, so that fighters handed out earlier stay as they were.
    entry.fighter = { ...entry.fighter, hp: character.hp, sp: character.sp }
  }
  return entry.fighter
}

/** How loaded the character is (`weightState` of its derived stats), from the same remembered answer. */
export function playerWeightState(character: Character, state: GameState, data: GameData): WeightState {
  return entryFor(character, state, data).weight
}
