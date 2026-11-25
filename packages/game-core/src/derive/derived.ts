import { STATS } from '@ro-idle/game-data'
/** HP_MEDITATIO (skill id 363): +1% max SP per level. */
const HP_MEDITATIO = 363
import type { Element, Job, Race, Size, Stats, WeaponType } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { bonusElement, bonusValue, refineBonus, statBonus } from '../equipment/bonus-set.ts'
import type { BonusSet } from '../equipment/bonus-set.ts'
import { collectBonuses } from '../equipment/collect.ts'
import { wornPieces } from '../equipment/worn.ts'
import type { Character, GameState } from '../state/types.ts'
import { attackSpeed } from './attack-speed.ts'
import { cardStatBonus } from './card-stats.ts'
import type { WornPiece } from '../equipment/worn.ts'
import { maxHp, maxSp } from './hp-sp.ts'
import '../statuses/buffs.ts'
import { applyStatusDefenses, applyStatusStats,statusAspdRate,statusPoolPercent } from '../statuses/registry.ts'
import { passiveAdjustments } from './passives.ts'
import type { PassiveAdjustments } from './passives.ts'
import { readHands, usesDexForBaseAttack } from './weapons.ts'
import type { HeldWeapon } from './weapons.ts'
import { weightCarried, weightLimit } from './weight.ts'

/**
 * Everything worked out from a character and its gear. Never saved: it is recomputed when needed.
 * Values are in the reference's units: `critical` and `perfectDodge` are times 10.
 */
export type Derived = {
  /** Stat points + job-level bonuses + gear. */
  stats: Stats
  maxHp: number
  maxSp: number
  /** Status attack: from STR, DEX and LUK, plus flat `baseAtk` bonuses. */
  baseAtk: number
  /** Right-hand weapon: its attack plus flat `atk` bonuses. Refine attack is separate, in `bonuses.refine`. */
  weaponAtk: number
  /** 1 to 4; 0 for bare hands. */
  weaponLevel: number
  /** `Fist` for bare hands. */
  weaponType: WeaponType
  weaponElement: Element
  weaponRefine: number
  /** A weapon held in the left hand alone (dual wield); null otherwise. */
  leftWeapon: HeldWeapon | null
  /** Attack of the worn ammunition, rolled separately from weapon attack; 0 without ammunition. */
  arrowAtk: number
  matkMin: number
  matkMax: number
  hit: number
  flee: number
  /** Critical chance times 10 (110 = 11%). */
  critical: number
  /** Perfect dodge times 10. */
  perfectDodge: number
  /** Hard defence from armour, 99 at most: a percentage off physical damage. */
  def: number
  /** Soft defence, from VIT. */
  def2: number
  mdef: number
  mdef2: number
  /** Time between two normal attacks. */
  attackDelayMs: number
  /** How long one swing takes: half of `attackDelayMs`. */
  attackMotionMs: number
  /** The number the status window shows. */
  aspd: number
  /** Reach of the normal attack in cells. */
  attackRangeCells: number
  /** Both weights are in the tenths `Item.weight` uses. Ammunition weighs nothing. */
  weightLimit: number
  weightCarried: number
  defenseElement: Element
  defenseElementLevel: number
  race: Race
  size: Size
  bonuses: BonusSet
  /** Ids of worn items whose effects were only partly translated. */
  untranslated: number[]
}

const SHORT_MAX = 32767
const USHORT_MAX = 65535
/** Hard defence and magic defence are a signed 8-bit number in Pre-Renewal (src/config/const.hpp:53-55). */
const DEF_MIN = -128
const DEF_MAX = 127
/** `max_def` in conf/battle/player.conf:132. `over_def_bonus` is 0, so defence above it is simply lost. */
const MAX_DEF = 99

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Applies a percentage bonus from gear the way the reference does: `value x (100 + percent) / 100`, cut off. */
function withPercent(value: number, percent: number): number {
  const rate = Math.max(100 + percent, 0)
  return rate === 100 ? value : Math.trunc((value * rate) / 100)
}

/**
 * The player's status as `status_calc_pc_sub` and `status_calc_misc` work it out, Pre-Renewal
 * (reference/src/map/status.cpp:3754-4660 and 2600-2765), with the character's timed buffs (`character.statuses`)
 * in it: every status listed counts, whatever its end time, so the caller drops the ones that have run out. See
 * docs/formulas/pre-renewal-core.md for each formula.
 *
 * It never throws: an unknown job, missing gear or an illegal set of gear still gives numbers.
 */
export function computeDerived(character: Character, state: GameState, data: GameData,freeCastLevel=0): Derived {
  const job = data.job(character.job)
  const bonuses = collectBonuses(character, state, data)
  const worn = wornPieces(character, state, data)
  const hands = readHands(worn, bonuses)
  const passives = passiveAdjustments(character, job, hands.statusType)
  const stats = totalStats(character, job, bonuses, passives, worn, data)
  const level = character.baseLevel
  const transcendent = job?.tier === 'transcendent'
  const levelIndex = Math.max(level, 1) - 1

  const speed = attackSpeed({
    delays: job?.baseAttackDelay,
    weaponType: hands.statusType,
    dual: hands.dual && hands.left !== null ? [hands.right.type, hands.left.type] : null,
    agi: stats.agi,
    dex: stats.dex,
    aspdPoints: bonusValue(bonuses, 'aspd'),
    // `aspdPercent` 1 is 1% faster: 10 off a rate of 1000 (pc.cpp:3976-3979).
    rateChange: -10 * bonusValue(bonuses, 'aspdPercent') + passives.aspdRate + statusAspdRate(character.statuses),freeCastLevel
  })

  // Magic attack: status.cpp:2511-2516 and 6239-6255.
  const matkBonus = bonusValue(bonuses, 'matk')
  const matkPercent = bonusValue(bonuses, 'matkPercent')
  const intSevenths = Math.trunc(stats.int / 7)
  const intFifths = Math.trunc(stats.int / 5)

  // The two defences that stage 3's buffs change (Angelus, Endure), after the gear's own percentages.
  const defenses = {
    // Soft defence: status.cpp:2712-2719, 4426-4434.
    def2: withPercent(clamp(bonusValue(bonuses, 'softDef') + stats.vit, 0, SHORT_MAX), bonusValue(bonuses, 'softDefPercent')),
    mdef: hardDefense(bonusValue(bonuses, 'mdef'), 0, bonusValue(bonuses, 'mdefPercent'))
  }
  applyStatusDefenses(character.statuses, defenses)

  return {
    stats,
    maxHp: maxHp({
      base: job?.baseHp[levelIndex],
      stat: stats.vit,
      transcendent,
      statFromEquipment: statBonus(bonuses, 'vit') - cardStatBonus('vit', character, worn, data),
      flat: bonusValue(bonuses, 'maxHp'),
      percent: bonusValue(bonuses, 'maxHpPercent'),statusPercent:statusPoolPercent(character.statuses,'hp')
    }),
    maxSp: maxSp({
      base: job?.baseSp[levelIndex],
      stat: stats.int,
      transcendent,
      statFromEquipment: statBonus(bonuses, 'int') - cardStatBonus('int', character, worn, data),
      flat: bonusValue(bonuses, 'maxSp'),
      percent: bonusValue(bonuses, 'maxSpPercent'),statusPercent:statusPoolPercent(character.statuses,'sp')+(character.skills[HP_MEDITATIO] ?? 0) // ref: status.cpp:3353-3354
    }),
    baseAtk: clamp(bonusValue(bonuses, 'baseAtk') + statusAttack(stats, hands.statusType), 0, USHORT_MAX),
    weaponAtk: hands.right.atk,
    weaponLevel: hands.right.level,
    weaponType: hands.right.type,
    weaponElement: hands.right.element,
    weaponRefine: hands.right.refine,
    leftWeapon: hands.left,
    arrowAtk: hands.arrowAtk,
    matkMin: withPercent(stats.int + intSevenths * intSevenths + matkBonus, matkPercent),
    matkMax: withPercent(stats.int + intFifths * intFifths + matkBonus, matkPercent),
    // Hit and flee: status.cpp:2704-2711, 4416-4424; passive skills come after the percentage (4480-4524).
    hit:
      withPercent(clamp(bonusValue(bonuses, 'hit') + level + stats.dex, 1, SHORT_MAX), bonusValue(bonuses, 'hitPercent')) +
      passives.hit,
    flee:
      withPercent(clamp(bonusValue(bonuses, 'flee') + level + stats.agi, 1, SHORT_MAX), bonusValue(bonuses, 'fleePercent')) +
      passives.flee,
    // The gear's `crit` and `perfectDodge` are in percent; the reference stores both times 10 (pc.cpp:3830-3841),
    // and so does `Derived`. Then status.cpp:2729-2738.
    // A katar doubles it (status.cpp:6146-6150); a status bonus is doubled the same way in applyFinalStatusModifiers.
    critical: katarCritical(hands.right.type, clamp(bonusValue(bonuses, 'crit') * 10 + 10 + Math.trunc((stats.luk * 10) / 3), 1, SHORT_MAX)),
    perfectDodge: clamp(bonusValue(bonuses, 'perfectDodge') * 10 + stats.luk + 10, 0, SHORT_MAX),
    def: hardDefense(
      worn.reduce((sum, w) => (w.source === 'ammo' ? sum : sum + w.item.defense), 0) + bonusValue(bonuses, 'def'),
      refineBonus(bonuses).armorDef,
      bonusValue(bonuses, 'defPercent')
    ),
    def2: defenses.def2,
    // A buff may lift magic defence past the gear cap of 99, up to what the field holds (status.cpp:7946, 8003).
    mdef: clamp(defenses.mdef, DEF_MIN, DEF_MAX),
    // Soft magic defence: status.cpp:2712-2719, 4426-4434.
    mdef2: withPercent(
      clamp(bonusValue(bonuses, 'softMdef') + stats.int + Math.trunc(stats.vit / 2), 0, SHORT_MAX),
      bonusValue(bonuses, 'softMdefPercent')
    ),
    attackDelayMs: speed.attackDelayMs,
    attackMotionMs: speed.attackMotionMs,
    aspd: speed.aspd,
    attackRangeCells: hands.rangeCells + passives.attackRange,
    weightLimit: weightLimit(job, character.stats.str, bonusValue(bonuses, 'maxWeight') + passives.maxWeight),
    weightCarried: weightCarried(character, worn, data),
    // status.cpp:3829-3841, pc.cpp:3907-3910: Neutral level 1 unless the armour gives an element.
    defenseElement: bonusElement(bonuses, 'armorElement') ?? 'Neutral',
    defenseElementLevel: 1,
    // The reference's "player human" race; of the monster races it is the one human-shaped things have.
    race: 'Demihuman',
    size: 'Medium',
    bonuses,
    untranslated: [...bonuses.untranslated]
  }
}

/**
 * Stat points + the job's bonuses up to the character's job level + passive skills + gear and cards
 * (status.cpp:4248-4302), then the timed buffs (`status_calc_str` and the like, status.cpp:6760-7120).
 */
function totalStats(
  character: Character,
  job: Job | undefined,
  bonuses: BonusSet,
  passives: PassiveAdjustments,
  worn: readonly WornPiece[],
  data: GameData
): Stats {
  const stats: Stats = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 }
  for (const bonus of job?.jobLevelBonuses ?? []) {
    if (bonus.jobLevel <= character.jobLevel) stats[bonus.stat] += bonus.amount
  }
  for (const stat of STATS) {
    stats[stat] = clamp(stats[stat] + passives.stats[stat] + character.stats[stat] + statBonus(bonuses, stat), 0, USHORT_MAX)
  }
  applyStatusStats(character.statuses, stats, (stat) => cardStatBonus(stat, character, worn, data))
  for (const stat of STATS) stats[stat] = clamp(stats[stat], 0, USHORT_MAX)
  return stats
}

/**
 * Status attack (`status_base_atk`, status.cpp:2424-2496): `main + (main/10)^2 + other/5 + LUK/5`. The main stat is
 * STR and the other DEX, except for bows, instruments, whips and guns, where they swap.
 */
function statusAttack(stats: Stats, weaponType: WeaponType): number {
  const [main, other] = usesDexForBaseAttack(weaponType) ? [stats.dex, stats.str] : [stats.str, stats.dex]
  const tens = Math.trunc(main / 10)
  return clamp(main + tens * tens + Math.trunc(other / 5) + Math.trunc(stats.luk / 5), 0, USHORT_MAX)
}

/**
 * Hard defence or hard magic defence (status.cpp:3917, 4096, 4575-4608; pc.cpp:3782-3805):
 * the gear's own defence and flat bonuses, + the rounded refine defence, then the percentage bonus, then the cap of
 * 99. It may be negative.
 */
function hardDefense(flat: number, refine: number, percent: number): number {
  const beforePercent = clamp(flat, DEF_MIN, DEF_MAX) + refine
  const rate = Math.max(100 + percent, 0)
  const value = rate === 100 ? beforePercent : clamp(Math.trunc((beforePercent * rate) / 100), DEF_MIN, DEF_MAX)
  return Math.min(value, MAX_DEF)
}

/** Critical times 10 with a katar in the right hand: doubled, after everything else (status.cpp:6146-6150). */
export function katarCritical(weaponType: string, critical: number): number {
  return weaponType === 'Katar' ? critical * 2 : critical
}
