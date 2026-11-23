import { tuning } from '../tuning.ts'
import { skillRulesProblem } from '../rules/skill-rules.ts'
import { SKILL } from '../skills/ids.ts'
import { TOWNS_WITHOUT_FLAG } from '../world/town.ts'

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A version 1 save (stage 2) made into a version 2 save (stage 3). It works on plain parsed JSON and copies what
 * it changes; a part that is not shaped as expected is left alone for the shape check to name.
 *
 * - Every character gains `ammo: null` and `statuses: {}`, and First Aid at level 1 (new characters are given it).
 * - Ammunition is no longer a worn piece: a piece under `equipment.ammo` becomes the character's `ammo` (its item
 *   id), the piece leaves the storage, and its arrow type is unlocked.
 * - `account.unlockedArrows` gains the plain Arrow.
 * - Rule lists: version 1 rules had only an id; rules without a condition and an action are dropped.
 * - Statuses of fighters in a fight in progress gain `level: 1` (version 1 never put any on a fighter).
 * - Every party gains `location`: the map it was farming, or its town. Version 1 had no travel and let a party
 *   farm its own town; such a party now stands idle in that town.
 *
 * Version 2 grew during stage 3 (skills first, then travel); no version 2 save was written outside tests before
 * both were in, so there is one step and no version 3.
 */
export function fromVersion1(old: unknown): unknown {
  if (!isObject(old) || !isObject(old.account) || !isObject(old.characters)) return old
  const account = old.account
  const storage = isObject(account.storage) ? account.storage : undefined
  const pieces: Json = { ...(storage !== undefined && isObject(storage.pieces) ? storage.pieces : {}) }
  const unlocked = new Set<unknown>(Array.isArray(account.unlockedArrows) ? account.unlockedArrows : [])
  unlocked.add(tuning.startingArrow)

  const characters: Json = {}
  for (const [id, value] of Object.entries(old.characters)) {
    if (!isObject(value)) {
      characters[id] = value
      continue
    }
    const equipment: Json = { ...(isObject(value.equipment) ? value.equipment : {}) }
    let ammo: unknown = null
    const wornAmmo = equipment.ammo
    const piece = typeof wornAmmo === 'string' ? pieces[wornAmmo] : undefined
    if (isObject(piece) && typeof piece.itemId === 'number') {
      ammo = piece.itemId
      unlocked.add(piece.itemId)
      delete pieces[wornAmmo as string]
    }
    delete equipment.ammo

    const skills: Json = { ...(isObject(value.skills) ? value.skills : {}) }
    skills[SKILL.NV_FIRSTAID] ??= 1
    const rules = Array.isArray(value.skillRules) ? value.skillRules.filter((rule) => skillRulesProblem([rule]) === null) : []
    characters[id] = { ...value, equipment, ammo, statuses: {}, skills, skillRules: rules }
  }

  return {
    ...old,
    account: {
      ...account,
      unlockedArrows: [...unlocked],
      ...(storage === undefined ? {} : { storage: { ...storage, pieces } })
    },
    characters,
    parties: isObject(old.parties) ? mapValues(old.parties, partyFromVersion1) : old.parties
  }
}

function mapValues(record: Json, change: (value: unknown) => unknown): Json {
  const result: Json = {}
  for (const [key, value] of Object.entries(record)) result[key] = change(value)
  return result
}

function partyFromVersion1(party: unknown): unknown {
  if (!isObject(party)) return party
  if (typeof party.targetMap === 'string' && (party.targetMap === party.town || TOWNS_WITHOUT_FLAG.includes(party.targetMap))) {
    return { ...party, targetMap: null, location: party.town, activity: { kind: 'idle' }, encounter: null }
  }
  const placed = { ...party, location: typeof party.targetMap === 'string' ? party.targetMap : party.town }
  if (!isObject(party.encounter)) return placed
  const encounter = party.encounter
  const side = (fighters: unknown): unknown => (Array.isArray(fighters) ? fighters.map(fighterFromVersion1) : fighters)
  return { ...placed, encounter: { ...encounter, players: side(encounter.players), monsters: side(encounter.monsters) } }
}

function fighterFromVersion1(fighter: unknown): unknown {
  if (!isObject(fighter) || !isObject(fighter.statuses)) return fighter
  return { ...fighter, statuses: mapValues(fighter.statuses, (status) => (isObject(status) ? { level: 1, ...status } : status)) }
}
