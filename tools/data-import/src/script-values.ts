import {
  ELEMENTS,
  EQUIP_SLOTS,
  MONSTER_CLASSES,
  RACES,
  SIZES,
  STATS,
  WEAPON_TYPES,
  type Amount,
  type AttackTrigger,
  type AutoCastOptions,
  type EquipSlot,
  type Stat,
  type StatusTrigger,
  type WeaponType
} from '@ro-idle/game-data'
import { findJob } from './job-list.ts'
import type { NameIndex } from './names.ts'
import type { Expr } from './script-parser.ts'

/** Thrown for anything in a script that has no typed equivalent; the statement then goes to the report. */
export class Untranslatable extends Error {}

/** Lookups a script needs to turn names into ids. */
export type ScriptContext = {
  items: NameIndex
  mobs: NameIndex
  skills: NameIndex
  /** Canonical status name for a name without its `SC_` / `Eff_` prefix, or null. */
  status(name: string): string | null
}

const fail = (why: string): never => {
  throw new Untranslatable(why)
}

/** Finds `name` in a list of allowed spellings without regard to case. */
function among<T extends string>(allowed: readonly T[], name: string): T | undefined {
  return allowed.find((a) => a.toLowerCase() === name.toLowerCase())
}

function constantName(e: Expr, prefix: string): string {
  if (e.type !== 'name' || !e.name.toLowerCase().startsWith(prefix.toLowerCase())) {
    return fail(`expected a ${prefix}* constant`)
  }
  return e.name.slice(prefix.length)
}

function oneOfConstants<T extends string, X extends string>(
  e: Expr,
  prefix: string,
  allowed: readonly T[],
  extra: Record<string, X>
): T | X {
  // Old scripts give the number behind the constant; `allowed` is in rAthena's numbering order.
  if (e.type === 'number') return allowed[e.value] ?? fail(`unknown ${prefix} number ${e.value}`)
  const name = constantName(e, prefix)
  return among(allowed, name) ?? extra[name.toLowerCase()] ?? fail(`unknown constant ${prefix}${name}`)
}

const PLAYER_RACES = { all: 'All', player: 'Player', player_human: 'Player', player_doram: 'Doram' } as const
const ALL = { all: 'All' } as const

// Trigger bit masks, from rAthena's battle flags.
const BF = { WEAPON: 0x1, MAGIC: 0x2, MISC: 0x4, SHORT: 0x10, LONG: 0x40, SKILL: 0x100, NORMAL: 0x200 }
const ATF = { SELF: 0x1, TARGET: 0x2, SHORT: 0x4, LONG: 0x8, WEAPON: 0x10, MAGIC: 0x20, MISC: 0x40, SKILL: 0x60 }

const NUMERIC_CONSTANTS: Record<string, number> = {
  ...Object.fromEntries(Object.entries(BF).map(([k, v]) => [`bf_${k.toLowerCase()}`, v])),
  ...Object.fromEntries(Object.entries(ATF).map(([k, v]) => [`atf_${k.toLowerCase()}`, v])),
  infinite_tick: -1,
  // Element numbers (src/map/map.hpp ELE_*).
  ...Object.fromEntries(
    ['neutral', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'dark', 'ghost', 'undead'].map((name, i) => [`ele_${name}`, i])
  ),
  // Pet intimacy thresholds (src/map/pet.hpp).
  pet_intimate_none: 0,
  pet_intimate_awkward: 1,
  pet_intimate_shy: 100,
  pet_intimate_neutral: 250,
  pet_intimate_cordial: 750,
  pet_intimate_loyal: 910,
  pet_intimate_max: 1000
}

/** Value of an expression made only of numbers and known numeric constants. */
export function constantInt(e: Expr): number {
  switch (e.type) {
    case 'number':
      return e.value
    case 'name':
      return NUMERIC_CONSTANTS[e.name.toLowerCase()] ?? fail(`unknown constant ${e.name}`)
    case 'unary':
      return e.op === '-' ? -constantInt(e.operand) : fail('not a constant')
    case 'binary': {
      const [l, r] = [constantInt(e.left), constantInt(e.right)]
      if (e.op === '|') return l | r
      if (e.op === '+') return l + r
      if (e.op === '&') return l & r
      return fail('not a constant')
    }
    default:
      return fail('not a constant')
  }
}

/** Decodes a `BF_*` mask, filling in the server's defaults for whatever the mask leaves out. */
export function attackTrigger(mask: number): AttackTrigger {
  let m = mask
  if ((m & (BF.SHORT | BF.LONG)) === 0) m |= BF.SHORT | BF.LONG
  if ((m & (BF.WEAPON | BF.MAGIC | BF.MISC)) === 0) m |= BF.WEAPON
  if ((m & (BF.SKILL | BF.NORMAL)) === 0) {
    if (m & (BF.MAGIC | BF.MISC)) m |= BF.SKILL
    if (m & BF.WEAPON) m |= BF.NORMAL
  }
  return {
    melee: (m & BF.SHORT) !== 0,
    ranged: (m & BF.LONG) !== 0,
    weapon: (m & BF.WEAPON) !== 0,
    magic: (m & BF.MAGIC) !== 0,
    misc: (m & BF.MISC) !== 0,
    normalAttacks: (m & BF.NORMAL) !== 0,
    skills: (m & BF.SKILL) !== 0
  }
}

/** Decodes an `ATF_*` mask, filling in the server's defaults. */
export function statusTrigger(mask: number): StatusTrigger {
  let m = mask
  if ((m & (ATF.SELF | ATF.TARGET)) === 0) m |= ATF.TARGET
  if ((m & (ATF.SHORT | ATF.LONG)) === 0) m |= ATF.SHORT | ATF.LONG
  if ((m & (ATF.WEAPON | ATF.MAGIC | ATF.MISC)) === 0) m |= ATF.WEAPON
  return {
    on: m & ATF.SELF ? 'self' : 'target',
    melee: (m & ATF.SHORT) !== 0,
    ranged: (m & ATF.LONG) !== 0,
    weapon: (m & ATF.WEAPON) !== 0,
    magic: (m & ATF.MAGIC) !== 0,
    misc: (m & ATF.MISC) !== 0
  }
}

function autoCastOptions(e: Expr): AutoCastOptions {
  const flags = constantInt(e)
  return { castOn: flags & 1 ? 'enemy' : 'self', randomLevel: (flags & 2) !== 0 }
}

/** `bStr` and friends to a stat name. */
export function statOf(e: Expr): Stat {
  const name = constantName(e, 'b')
  return among(STATS, name) ?? fail(`unknown stat b${name}`)
}

export function weaponTypeOf(e: Expr): WeaponType {
  const name = constantName(e, 'W_')
  return among(WEAPON_TYPES, name) ?? fail(`unknown weapon type W_${name}`)
}

const EQUIP_INDEX: Record<string, EquipSlot> = {
  eqi_head_top: 'headTop',
  eqi_head_mid: 'headMid',
  eqi_head_low: 'headLow',
  eqi_armor: 'armor',
  eqi_hand_r: 'rightHand',
  eqi_hand_l: 'leftHand',
  eqi_garment: 'garment',
  eqi_shoes: 'shoes'
}

export function equipSlotOf(e: Expr): EquipSlot {
  const slot = e.type === 'name' ? EQUIP_INDEX[e.name.toLowerCase()] : undefined
  return slot !== undefined && EQUIP_SLOTS.includes(slot) ? slot : fail('unknown equipment slot')
}

/** `Job_Lord_Knight` to the job name used in the data; jobs outside this game cannot be translated. */
export function jobOf(e: Expr): string {
  const name = constantName(e, 'Job_')
  return findJob(name)?.name ?? fail(`job ${name} is not in this game`)
}

function idOf(e: Expr, index: NameIndex, what: string): number {
  const key = e.type === 'number' || e.type === 'string' ? e.value : e.type === 'name' ? e.name : null
  const id = key === null ? null : index.id(key)
  return id ?? fail(`unknown ${what}`)
}

export const skillIdOf = (e: Expr, ctx: ScriptContext): number => idOf(e, ctx.skills, 'skill')
export const itemIdOf = (e: Expr, ctx: ScriptContext): number => idOf(e, ctx.items, 'item')
export const mobIdOf = (e: Expr, ctx: ScriptContext): number => idOf(e, ctx.mobs, 'monster')

/** `IG_BlueBox` to `BLUEBOX`. */
export const itemGroupOf = (e: Expr): string => constantName(e, 'IG_').toUpperCase()

export function statusOf(e: Expr, prefix: 'SC_' | 'Eff_', ctx: ScriptContext): string {
  const name = constantName(e, prefix)
  return ctx.status(name) ?? fail(`unknown status ${prefix}${name}`)
}

/**
 * Converts one script argument into the value of a bonus field, by the field's kind in `BONUS_SHAPES`.
 * `toAmount` handles the numeric kinds, which may be formulas.
 */
export function fieldValue(kind: string, e: Expr, ctx: ScriptContext, toAmount: (e: Expr) => Amount): unknown {
  switch (kind) {
    case 'amount':
      return toAmount(e)
    case 'race':
      return oneOfConstants(e, 'RC_', RACES, PLAYER_RACES)
    case 'element':
      return oneOfConstants(e, 'Ele_', ELEMENTS, ALL)
    case 'size':
      return oneOfConstants(e, 'Size_', SIZES, ALL)
    case 'class':
      return oneOfConstants(e, 'Class_', MONSTER_CLASSES, ALL)
    case 'raceGroup':
      if (e.type === 'number') return RACE_GROUP_NUMBERS[e.value] ?? fail(`unknown race group ${e.value}`)
      return raceGroupName(constantName(e, 'RC2_'))
    case 'status':
      return statusOf(e, 'Eff_', ctx)
    case 'skillId':
      return skillIdOf(e, ctx)
    case 'itemId':
      return itemIdOf(e, ctx)
    case 'mobId':
      return mobIdOf(e, ctx)
    case 'itemGroup':
      return itemGroupOf(e)
    case 'resource': {
      const which = constantInt(e)
      return which === 1 ? 'hp' : which === 2 ? 'sp' : fail('unknown regeneration type')
    }
    case 'attackTrigger':
      return attackTrigger(constantInt(e))
    case 'statusTrigger':
      return statusTrigger(constantInt(e))
    case 'autoCast':
      return autoCastOptions(e)
    default:
      return fail(`no conversion for field kind ${kind}`)
  }
}

/** The first race groups by their rAthena number, for old scripts that use the number. */
const RACE_GROUP_NUMBERS = [undefined, 'Goblin', 'Kobold', 'Orc', 'Golem', 'Guardian', 'Ninja']

/** `RC2_GVG` to the spelling the monster database uses (`Gvg`). */
function raceGroupName(name: string): string {
  return name
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('_')
}
