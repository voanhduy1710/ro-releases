import { BONUS_SHAPES } from '@ro-idle/game-data'
import type { Amount, BonusKind, Effect, ItemCombo } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { Character, GameState } from '../state/types.ts'
import { evalAmount } from './amounts.ts'
import { destinationOf } from './bonus-homes.ts'
import type { BonusSource } from './bonus-homes.ts'
import { addBonus, emptyBonusSet } from './bonus-set.ts'
import type { BonusSet, RefineBonus, ResolvedBonusEffect } from './bonus-set.ts'
import { evalCondition } from './conditions.ts'
import { wearsAll, wornPieces } from './worn.ts'
import { bonusPet } from '../companions/pet-bonus.ts'
import type { EffectContext, WornPiece } from './worn.ts'
import {addPassiveBonuses} from '../skills/passives.ts'
import {statusBonuses} from '../statuses/registry.ts'

/**
 * Everything the character's gear gives: worn pieces, their cards, refine levels and complete combos, gathered in
 * the reference's order (`status_calc_pc_sub`, reference/src/map/status.cpp:3905-4144): equipment, ammunition,
 * combos, then cards.
 *
 * Effects that are not passive bonuses (heals, statuses, timed bonuses) are left out; `grantSkill` is kept in
 * `grantedSkills`. A partly translated item gives what was translated and is named in `untranslated`; gear with a timed bonus is named in `inactive`.
 *
 * Learned passive skills add nothing here: the skill data carries no effects, so what they give is worked out
 * where it applies (`derive/passives.ts` for stats, `combat/physical.ts` for damage).
 *
 * A `random` amount on gear is rolled from a seed made of the piece and the item, not from the game's random
 * source: gathering bonuses must not change the state, and the same piece must give the same numbers every time
 * they are gathered.
 */
export function collectBonuses(character: Character, state: GameState, data: GameData): BonusSet {
  const worn = wornPieces(character, state, data)
  const set = emptyBonusSet()
  const untranslated = new Set<number>()
  // Timed bonuses (autobonus) are skipped by `addEffects` until the status engine (stage 5 Task 1) runs them.
  const inactive = new Set<number>()
  const pet = bonusPet(character, state, data)
  const petIntimacy = pet?.pet.intimacy ?? 0
  const context = (refine: number): EffectContext => ({ character, data, worn, refine, petIntimacy })

  for (const w of worn) {
    if (!w.item.fullyTranslated) untranslated.add(w.item.id)
    if (w.item.hasInactiveEffects) inactive.add(w.item.id)
    addEffects(set, w.item.effects, w.source, context(w.piece.refine), rngFor(w.piece.id, w.item.id))
  }

  for (const { combo, itemIds } of activeCombos(worn, data)) {
    if (!combo.fullyTranslated) for (const id of itemIds) untranslated.add(id)
    if (combo.hasInactiveEffects) for (const id of itemIds) inactive.add(id)
    addEffects(set, combo.effects, 'main', context(0), rngFor('combo', ...itemIds))
  }

  for (const w of worn) {
    // Ammunition has no card slots the reference would read (status.cpp:4104).
    for (const card of w.source === 'ammo' ? [] : w.cards) {
      if (!card.fullyTranslated) untranslated.add(card.id)
      if (card.hasInactiveEffects) inactive.add(card.id)
      addEffects(set, card.effects, w.source, context(w.piece.refine), rngFor(w.piece.id, card.id))
    }
  }

  // Stage 6 Task 4b: the script of the pet out with the character, after the gear (status.cpp:4205-4210).
  if (pet !== null) {
    if (!pet.row.fullyTranslated) untranslated.add(pet.row.eggItemId)
    addEffects(set, pet.row.effects, 'main', context(0), rngFor('pet', pet.row.mobId))
  }

  const refine = refineOf(worn, data)
  if (Object.values(refine).some((value) => value !== 0)) set.refine = refine
  set.untranslated = [...untranslated]
  if (inactive.size > 0) set.inactive = [...inactive]
  // Reference status_calc_pc adds learned/status resistance to the same bonus tables after gear/cards.
  addPassiveBonuses(set,character)
  for(const bonus of statusBonuses(character.statuses))addBonus(set,'main',bonus)
  return set
}

/** Adds the passive bonuses among `effects` whose condition holds. */
function addEffects(set: BonusSet, effects: readonly Effect[], source: BonusSource, ctx: EffectContext, rng: Rng): void {
  for (const effect of effects) {
    if (effect.when !== undefined && !evalCondition(effect.when, ctx, rng)) continue
    if (effect.kind === 'grantSkill') {
      // Ammunition lends no skills; of several levels of one skill the highest counts (pc.cpp:5466-5475).
      if (source === 'ammo') continue
      const granted = (set.grantedSkills ??= {})
      granted[effect.skillId] = Math.max(granted[effect.skillId] ?? 0, evalAmount(effect.level, ctx, rng))
      continue
    }
    if (!Object.hasOwn(BONUS_SHAPES, effect.kind)) continue
    const bonus = resolveBonus(effect, ctx, rng)
    const destination = destinationOf(bonus.kind, source, bonus)
    if (destination !== 'drop') addBonus(set, destination, bonus)
  }
}

/** Works out every amount of a bonus; which fields are amounts is read from `BONUS_SHAPES`. */
function resolveBonus(effect: Effect, ctx: EffectContext, rng: Rng): ResolvedBonusEffect {
  const kind = effect.kind as BonusKind
  const shape: Record<string, string> = BONUS_SHAPES[kind]
  const fields: Record<string, unknown> = effect
  const resolved: Record<string, unknown> = { kind }
  for (const [field, fieldKind] of Object.entries(shape)) {
    const value = fields[field]
    if (value === undefined) continue
    resolved[field] = fieldKind.startsWith('amount') ? evalAmount(value as Amount, ctx, rng) : value
  }
  return resolved as ResolvedBonusEffect
}

/**
 * The combos whose pieces are all worn, once for every complete set: in the reference each set is a combo of its
 * own, so two complete sets give the bonus twice (pc.cpp:11803-11910, status.cpp:4056-4090).
 */
function activeCombos(worn: readonly WornPiece[], data: GameData): { combo: ItemCombo; itemIds: number[] }[] {
  const combos = new Set<ItemCombo>()
  for (const w of worn) for (const id of [w.item.id, ...w.piece.cards]) for (const c of data.combosFor(id)) combos.add(c)
  const active: { combo: ItemCombo; itemIds: number[] }[] = []
  for (const combo of combos) {
    for (const itemIds of combo.sets) if (itemIds.length >= 2 && wearsAll(worn, itemIds)) active.push({ combo, itemIds })
  }
  return active
}

/**
 * Refine bonuses (status.cpp:3931-4014, 4096; table lookup status.cpp:415-463).
 * Weapon: the table's bonus for the weapon level, divided by 100, for the hand that holds it, and the over-refine
 * range likewise. Armour: the bonuses of all pieces are added first, then (sum + 50) / 100 is the defence.
 */
function refineOf(worn: readonly WornPiece[], data: GameData): RefineBonus {
  const refine: RefineBonus = { weaponAtk: 0, weaponOverRefine: 0, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 }
  let armorHundredths = 0
  for (const w of worn) {
    if (w.source === 'ammo' || !w.item.refineable || w.piece.refine <= 0) continue
    const isWeapon = w.item.type === 'Weapon'
    if (!isWeapon && w.item.type !== 'Armor') continue
    const table = data.refine.find((t) => (isWeapon ? t.group === 'Weapon' && t.level === w.item.weaponLevel : t.group === 'Armor'))
    const step = table?.steps[Math.min(w.piece.refine, table.steps.length) - 1]
    if (step === undefined) continue
    if (!isWeapon) armorHundredths += step.bonus
    else if (w.source === 'leftWeapon') {
      refine.leftWeaponAtk += Math.trunc(step.bonus / 100)
      refine.leftWeaponOverRefine = Math.trunc(step.randomBonus / 100)
    } else {
      refine.weaponAtk += Math.trunc(step.bonus / 100)
      refine.weaponOverRefine = Math.trunc(step.randomBonus / 100)
    }
  }
  refine.armorDef = Math.trunc((armorHundredths + 50) / 100)
  return refine
}

/** A random source that depends only on what is being worked out, so the same piece always rolls the same. */
function rngFor(...parts: (string | number)[]): Rng {
  let hash = 2166136261
  for (const char of parts.join(':')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return createRng(hash >>> 0)
}
