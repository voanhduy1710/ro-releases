import { MERCENARY_TYPES } from './types.ts'
import type { UpkeepStopReason } from './types.ts'

/** The companions' part of the save: the migration that adds the fields, and the shape check (save/validate.ts). */

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Stage 6 Tasks 4b, 5, 6, for `fromVersion2`: the account gains `pets: {}` and `tameOrders: []`, every character
 * `petId`, `homunculus`, `mercenary` and `mercenaryOrder` of null and `mercenaryLoyalty` of 0 with each guild, each
 * unless already there. Works on plain parsed JSON and copies what it changes.
 */
export function withCompanionFields(old: Json): Json {
  let changed = old
  const account = old.account
  if (isObject(account)) changed = { ...changed, account: { pets: {}, tameOrders: [], ...account } }
  if (isObject(old.characters)) {
    const characters: Json = {}
    for (const [id, character] of Object.entries(old.characters)) {
      characters[id] = isObject(character)
        ? {
            petId: null,
            homunculus: null,
            mercenary: null,
            mercenaryOrder: null,
            mercenaryLoyalty: { Archer: 0, Lancer: 0, Swordman: 0 },
            ...character
          }
        : character
    }
    changed = { ...changed, characters }
  }
  return changed
}

const REASONS: readonly UpkeepStopReason[] = ['noFood', 'noZeny', 'baseLevelTooLow', 'loyaltyTooLow']
const STAT_KEYS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'] as const
/** Loyalty and game times are kept well inside the safe integers. */
const MAX_LOYALTY = 32_767

const isInt = (value: unknown, min: number, max: number): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const isTime = (value: unknown): boolean => isInt(value, 0, Number.MAX_SAFE_INTEGER)

function describe(value: unknown): string {
  if (value === undefined) return 'nothing'
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'a list'
  return typeof value === 'object' ? 'an object' : `${typeof value} ${JSON.stringify(value)}`
}

/** Each check gives `path: what was expected, found …`, or null. */
type Check = (value: unknown) => boolean
const whole = (min: number, max: number): [Check, string] => [(v) => isInt(v, min, max), `a whole number from ${min} to ${max}`]
const TIME: [Check, string] = [isTime, 'a whole number of 0 or more']
const TIME_OR_NULL: [Check, string] = [(v) => v === null || isTime(v), 'a whole number of 0 or more, or null']
const TEXT: [Check, string] = [(v) => typeof v === 'string', 'text']
const BOOL: [Check, string] = [(v) => typeof v === 'boolean', 'true or false']
const REASON: [Check, string] = [(v) => v === null || REASONS.includes(v as UpkeepStopReason), `null or one of ${REASONS.join(', ')}`]

function fieldsProblem(value: unknown, path: string, spec: Record<string, [Check, string]>): string | null {
  if (!isObject(value)) return `${path}: expected an object, found ${describe(value)}`
  for (const [name, [check, label]] of Object.entries(spec)) {
    if (!check(value[name])) return `${path}.${name}: expected ${label}, found ${describe(value[name])}`
  }
  return null
}

const PET = {
  id: TEXT,
  mobId: whole(1, 2_147_483_647),
  name: TEXT,
  intimacy: whole(0, 1000),
  hunger: whole(0, 100),
  accessory: BOOL,
  nextHungerAtMs: TIME_OR_NULL,
  upkeepStopped: REASON
}
const HOMUNCULUS = {
  kind: TEXT,
  name: TEXT,
  level: whole(1, 999),
  exp: whole(0, Number.MAX_SAFE_INTEGER),
  hp: whole(0, Number.MAX_SAFE_INTEGER),
  sp: whole(0, Number.MAX_SAFE_INTEGER),
  maxHp: whole(0, Number.MAX_SAFE_INTEGER),
  maxSp: whole(0, Number.MAX_SAFE_INTEGER),
  intimacy: whole(0, 100_000),
  hunger: whole(0, 100),
  skillPoints: whole(0, 10_000),
  evolved: BOOL,
  alive: BOOL,
  nextHungerAtMs: TIME,
  upkeepStopped: REASON
}
const MERCENARY = { mercId: whole(1, 2_147_483_647), hp: whole(0, Number.MAX_SAFE_INTEGER), sp: whole(0, Number.MAX_SAFE_INTEGER), contractEndsAtMs: TIME, kills: whole(0, Number.MAX_SAFE_INTEGER) }
const ORDER = {
  type: [(v: unknown) => MERCENARY_TYPES.includes(v as never), `one of ${MERCENARY_TYPES.join(', ')}`] as [Check, string],
  grade: whole(1, 10),
  autoRenew: BOOL,
  retryAtMs: TIME_OR_NULL,
  upkeepStopped: REASON
}

function petsProblem(pets: unknown, path: string): string | null {
  if (pets === undefined) return null
  if (!isObject(pets)) return `${path}: expected an object, found ${describe(pets)}`
  for (const [id, pet] of Object.entries(pets)) {
    const problem = fieldsProblem(pet, `${path}.${id}`, PET)
    if (problem !== null) return problem
    if ((pet as Json).id !== id) return `${path}.${id}.id: expected "${id}", the key it is stored under, found ${describe((pet as Json).id)}`
  }
  return null
}

function tameOrdersProblem(orders: unknown, path: string): string | null {
  if (orders === undefined) return null
  if (!Array.isArray(orders)) return `${path}: expected a list, found ${describe(orders)}`
  const seen = new Set<unknown>()
  for (const [index, order] of orders.entries()) {
    const problem = fieldsProblem(order, `${path}[${index}]`, { mobId: whole(1, 2_147_483_647), characterId: TEXT })
    if (problem !== null) return problem
    const mobId = (order as Json).mobId
    if (seen.has(mobId)) return `${path}[${index}].mobId: expected one order per monster, found ${describe(mobId)} twice`
    seen.add(mobId)
  }
  return null
}

function homunculusProblem(h: unknown, path: string): string | null {
  if (h === undefined || h === null) return null
  const problem = fieldsProblem(h, path, HOMUNCULUS)
  if (problem !== null) return problem
  const record = h as Json
  const unlocked = record.unlockedSkills
  if (unlocked !== undefined && (!Array.isArray(unlocked) || unlocked.some(id => !isInt(id, 1, 2_147_483_647)) || new Set(unlocked).size !== unlocked.length)) return `${path}.unlockedSkills: expected distinct positive skill ids`
  const stats = record.stats
  if (!isObject(stats)) return `${path}.stats: expected an object, found ${describe(stats)}`
  for (const stat of STAT_KEYS) {
    if (!isInt(stats[stat], 0, 1_000_000)) return `${path}.stats.${stat}: expected a whole number from 0 to 1000000, found ${describe(stats[stat])}`
  }
  const skills = record.skills
  if (!isObject(skills)) return `${path}.skills: expected an object, found ${describe(skills)}`
  for (const [id, level] of Object.entries(skills)) {
    if (!/^\d+$/.test(id) || !isInt(level, 1, 100)) return `${path}.skills.${id}: expected a skill id and a level from 1 to 100`
  }
  return null
}

function loyaltyProblem(loyalty: unknown, path: string): string | null {
  if (loyalty === undefined) return null
  if (!isObject(loyalty)) return `${path}: expected an object, found ${describe(loyalty)}`
  for (const key of Object.keys(loyalty)) {
    if (!MERCENARY_TYPES.includes(key as never)) return `${path}.${key}: expected only ${MERCENARY_TYPES.join(', ')}`
  }
  for (const type of MERCENARY_TYPES) {
    if (!isInt(loyalty[type], 0, MAX_LOYALTY)) return `${path}.${type}: expected a whole number from 0 to ${MAX_LOYALTY}, found ${describe(loyalty[type])}`
  }
  return null
}

/** The first thing wrong with one character's companion fields (each may be left out); null when nothing is. */
export function companionCharacterProblem(character: Json, path: string): string | null {
  const petId = character.petId
  if (petId !== undefined && petId !== null && typeof petId !== 'string') return `${path}.petId: expected text or null, found ${describe(petId)}`
  const mercenary = character.mercenary
  const order = character.mercenaryOrder
  return (
    homunculusProblem(character.homunculus, `${path}.homunculus`) ??
    (mercenary === undefined || mercenary === null ? null : fieldsProblem(mercenary, `${path}.mercenary`, MERCENARY)) ??
    (order === undefined || order === null ? null : fieldsProblem(order, `${path}.mercenaryOrder`, ORDER)) ??
    loyaltyProblem(character.mercenaryLoyalty, `${path}.mercenaryLoyalty`)
  )
}

/**
 * The first thing wrong with the companions of a save whose top level, account and characters are already known
 * to be objects: the account's pets and taming orders, each character's fields, and that every `petId` names a pet
 * of the account that no other character has out.
 */
export function companionsProblem(save: unknown): string | null {
  const root = save as Json
  const account = root.account as Json
  const problem = petsProblem(account.pets, 'account.pets') ?? tameOrdersProblem(account.tameOrders, 'account.tameOrders')
  if (problem !== null) return problem
  const pets = isObject(account.pets) ? account.pets : {}
  const owners = new Map<string, string>()
  for (const [id, character] of Object.entries(root.characters as Json)) {
    const record = character as Json
    const found = companionCharacterProblem(record, `characters.${id}`)
    if (found !== null) return found
    const petId = record.petId
    if (typeof petId !== 'string') continue
    if (!Object.hasOwn(pets, petId)) return `characters.${id}.petId: expected a pet of account.pets, found ${describe(petId)}`
    const other = owners.get(petId)
    if (other !== undefined) return `characters.${id}.petId: ${petId} is already out with ${other}`
    owners.set(petId, id)
  }
  return null
}
