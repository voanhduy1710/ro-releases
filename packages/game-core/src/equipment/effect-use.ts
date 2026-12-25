import { BONUS_SHAPES } from '@ro-idle/game-data'
import type { BonusKind, Effect, Item } from '@ro-idle/game-data'
import '../skills/all.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import { BONUS_HOMES } from './bonus-homes.ts'
import type { UnreadBonusKind } from './bonus-homes.ts'

/**
 * Which effects of gear, cards and ammunition do something in this version, so that the app can say it before a card
 * goes into a piece for good (review of 25 December 2026, problem 5). Nothing is listed here a second time: whether a
 * kind of bonus is used is the `unread` mark of `BONUS_HOMES`, which the rules themselves are bound to, and whether a
 * skill is in this version is the skill registry.
 */

/** When a missing effect would happen: while the item is worn, once when it is put on, or once when it is taken off. */
export type MissingEffect = { at: 'worn' | 'putOn' | 'takenOff'; effect: Effect }

export type GearEffects = {
  /**
   * `plain`: the item has no effect besides its attack or defence. `works`: all of its effects do something.
   * `part`: some do and some do not. `none`: it has effects and none of them does anything.
   */
  state: 'plain' | 'works' | 'part' | 'none'
  /** The effects that do nothing, in the order of the item. Empty when what is missing has no typed form at all. */
  missing: MissingEffect[]
  /** A further part of the item could not be translated from the reference (`Item.fullyTranslated`). */
  untranslated: boolean
}

/** Kinds that name a skill of the wearer: they do nothing when that skill is not in this version. */
const BY_OWN_SKILL: ReadonlySet<Effect['kind']> = new Set<BonusKind>(['skillDamagePercent', 'castTimePercent', 'skillHealPercent', 'skillSpCostReduction'])

/** True when no rule reads the kind at all, whatever its fields say. */
export function isUnreadBonus(kind: Effect['kind']): kind is UnreadBonusKind {
  return Object.hasOwn(BONUS_SHAPES, kind) && 'unread' in BONUS_HOMES[kind as BonusKind]
}

/**
 * True when wearing an item with this effect changes something in this version.
 *
 * Besides the bonuses, gear can hold effects that happen at a moment; `collectBonuses` leaves all of them out:
 * - `timedBonus` (autobonus): nothing starts it.
 * - `grantSkill`: a lent passive is not read (the rules ask for learned skills, `Character.skills`), and a lent active
 *   skill cannot be chosen: the app's rule editor offers learned skills only (`skillChoices`, which has a test for it).
 * - heals, statuses and the like when gear is put on or taken off.
 */
export function effectWorks(effect: Effect): boolean {
  if (!Object.hasOwn(BONUS_SHAPES, effect.kind) || isUnreadBonus(effect.kind)) return false
  // Healing items get the bonus of the item itself and of all healing items, not that of their group (items/consumables.ts).
  if (effect.kind === 'itemHealPercent' && effect.itemGroup !== undefined) return false
  if (BY_OWN_SKILL.has(effect.kind) && 'skillId' in effect && effect.skillId !== undefined) return hasSkillHandler(effect.skillId)
  return true
}

const PLAIN: GearEffects = Object.freeze({ state: 'plain', missing: [], untranslated: false })

/** What of a card, a piece of gear or ammunition works in this version. Every other item is `plain`: it is not worn. */
export function gearEffects(item: Item): GearEffects {
  if (item.type !== 'Card' && item.type !== 'Weapon' && item.type !== 'Armor' && item.type !== 'Ammo') return PLAIN
  const missing: MissingEffect[] = []
  let working = 0
  for (const effect of item.effects) {
    if (effectWorks(effect)) working++
    else missing.push({ at: 'worn', effect })
  }
  // Ending a status when gear comes off only cleans up after what the item did; nothing is lost without it.
  for (const effect of item.equipEffects) if (effect.kind !== 'endStatus') missing.push({ at: 'putOn', effect })
  for (const effect of item.unequipEffects) if (effect.kind !== 'endStatus') missing.push({ at: 'takenOff', effect })
  const untranslated = !item.fullyTranslated
  if (missing.length > 0 || untranslated) return { state: working > 0 ? 'part' : 'none', missing, untranslated }
  if (working > 0) return { state: 'works', missing, untranslated }
  // A script without a single effect speaks of things this game does not have (monsters of the castle sieges).
  return item.script === null ? PLAIN : { state: 'none', missing, untranslated }
}
