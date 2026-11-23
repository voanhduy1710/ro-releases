import type { Pet as PetRow } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { petOutWith } from './fields.ts'
import type { Pet } from './types.ts'

/**
 * The pet whose script bonuses the character gets, with its data row: the pet out with it, unless
 * `tuning.petBonusNeedsAccessory` asks for an accessory the pet does not wear. Null when there is none.
 *
 * In the reference the script runs for any pet out (status.cpp:4205-4210: `run_script(pet_bonus_script, …)` with no
 * accessory check); `pet_equip_required: yes` (conf/battle/pet.conf) only holds back the old support bonus and
 * support skills (status.cpp:4211, pet.cpp:711, 812).
 */
export function bonusPet(character: Character, state: GameState, data: GameData): { pet: Pet; row: PetRow } | null {
  const pet = petOutWith(character, state)
  if (pet === null) return null
  const row = data.pet(pet.mobId)
  if (row === undefined) return null
  if (tuning.petBonusNeedsAccessory && row.equipItemId !== null && !pet.accessory) return null
  return { pet, row }
}

/**
 * The `petIntimacy` operand of effect conditions (contract A9): the intimacy of the character's pet, as the
 * script's `getpetinfo(PETINFO_INTIMATE)` reads it (script.cpp:15978); 0 with no pet out (or one held back by
 * `tuning.petBonusNeedsAccessory`).
 */
export function petIntimacyFor(character: Character, state: GameState, data: GameData): number {
  return bonusPet(character, state, data)?.pet.intimacy ?? 0
}

/**
 * The intimacy values at which a pet's script gives something else, read once per GameData from the effects of its
 * `pets.json` row: a cut `c` means the bonuses at `c - 1` and at `c` may differ. `'all'` when the operand is used in
 * any other way (inside an amount, or compared with something that is not a whole number), so that every change of
 * intimacy may matter. In the data today every pet has the single cut 910 (`PET_INTIMATE_LOYAL`).
 */
export type IntimacyCuts = readonly number[] | 'all'

const cutsByData = new WeakMap<GameData, Map<number, IntimacyCuts>>()

export function intimacyCuts(data: GameData, mobId: number): IntimacyCuts {
  let byMob = cutsByData.get(data)
  if (byMob === undefined) {
    byMob = new Map()
    cutsByData.set(data, byMob)
  }
  let cuts = byMob.get(mobId)
  if (cuts === undefined) {
    const row = data.pet(mobId)
    cuts = row === undefined ? [] : cutsOf(row.effects)
    byMob.set(mobId, cuts)
  }
  return cuts
}

function cutsOf(effects: unknown): IntimacyCuts {
  const found = new Set<number>()
  let all = false
  const isOperand = (node: unknown): boolean => typeof node === 'object' && node !== null && (node as { kind?: unknown }).kind === 'petIntimacy'
  const walk = (node: unknown): void => {
    if (all || typeof node !== 'object' || node === null) return
    const record = node as Record<string, unknown>
    if (record.kind === 'petIntimacy') {
      all = true
      return
    }
    if (record.kind === 'compare' && (isOperand(record.left) || isOperand(record.right))) {
      const left = isOperand(record.left)
      const other = left ? record.right : record.left
      const op = String(record.op)
      if (typeof other !== 'number' || !Number.isInteger(other)) {
        all = true
        return
      }
      // `intimacy op k` (or `k op intimacy`, the same with the sides swapped): where its truth can change.
      const flipped: Record<string, string> = { lt: 'gt', le: 'ge', gt: 'lt', ge: 'le', eq: 'eq', ne: 'ne' }
      const o = left ? op : (flipped[op] ?? op)
      if (o === 'ge' || o === 'lt') found.add(other)
      else if (o === 'gt' || o === 'le') found.add(other + 1)
      else {
        found.add(other)
        found.add(other + 1)
      }
      return
    }
    for (const value of Object.values(record)) walk(value)
  }
  walk(effects)
  return all ? 'all' : [...found].sort((a, b) => a - b)
}

/** Which band of `cuts` an intimacy falls in: equal bands give equal bonuses. With `'all'`, the intimacy itself. */
export function intimacyBand(cuts: IntimacyCuts, intimacy: number): number {
  if (cuts === 'all') return intimacy
  let band = 0
  for (const cut of cuts) if (intimacy >= cut) band++
  return band
}

/**
 * What the character's pet adds to its numbers, as two numbers: equal pairs mean equal bonuses (the pet's monster,
 * or -1 for none, and the band of its intimacy; `tuning.petBonusNeedsAccessory` and the accessory are in `bonusPet`).
 */
export function petBonusKey(character: Character, state: GameState, data: GameData): { mobId: number; band: number } {
  const pet = bonusPet(character, state, data)
  if (pet === null) return { mobId: -1, band: 0 }
  return { mobId: pet.row.mobId, band: intimacyBand(intimacyCuts(data, pet.row.mobId), pet.pet.intimacy) }
}
