/**
 * A check that parsed save data has the shape of `GameState`: the top level, and the required plain fields of
 * the account, of each character (with its statuses and rule list), of each party (with what it is doing) and of
 * the fighters in a fight in progress. It is not a full schema; it is what stops a damaged or hand-edited save
 * from reaching the rules as a half-built state.
 */
import { buildPlanProblem } from '../character/build-plan.ts'
import { skillRulesProblem } from '../rules/skill-rules.ts'
import { jobChangeFieldsProblem } from '../jobs/job-change-shape.ts'
import { autoSellRulesProblem } from '../storage/auto-sell-rules.ts'
import { bossOrderProblem, bossTimersProblem } from '../bosses/timer-shape.ts'
import { companionsProblem } from '../companions/shape.ts'
import { backgroundProblem } from '../background/shape.ts'

type Kind = 'number' | 'nonNegative' | 'wholeMs' | 'string' | 'boolean' | 'object' | 'array' | 'stringOrNull' | 'objectOrNull' | 'numberOrNull'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const CHECKS: Record<Kind, { label: string; test: (value: unknown) => boolean }> = {
  number: { label: 'a number', test: (value) => typeof value === 'number' && Number.isFinite(value) },
  nonNegative: { label: 'a number of 0 or more', test: (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 },
  // The game clock: `advance` moves it in whole milliseconds, so a fraction or a negative time is refused.
  wholeMs: { label: 'a whole number of 0 or more', test: (value) => Number.isSafeInteger(value) && (value as number) >= 0 },
  string: { label: 'text', test: (value) => typeof value === 'string' },
  boolean: { label: 'true or false', test: (value) => typeof value === 'boolean' },
  object: { label: 'an object', test: isObject },
  array: { label: 'a list', test: Array.isArray },
  stringOrNull: { label: 'text or null', test: (value) => value === null || typeof value === 'string' },
  objectOrNull: { label: 'an object or null', test: (value) => value === null || isObject(value) },
  numberOrNull: { label: 'a number or null', test: (value) => value === null || (typeof value === 'number' && Number.isFinite(value)) }
}

const TOP: Record<string, Kind> = {
  version: 'number',
  clockMs: 'wholeMs',
  rngState: 'number',
  nextIds: 'object',
  settings: 'object',
  account: 'object',
  characters: 'object',
  parties: 'object',
  bosses: 'object'
}
const NEXT_IDS: Record<string, Kind> = { character: 'number', party: 'number', piece: 'number' }
const SETTINGS: Record<string, Kind> = { expRate: 'number', dropRate: 'number', debug: 'boolean' }
const ACCOUNT: Record<string, Kind> = { zeny: 'number', slots: 'number', storage: 'object', unlockedArrows: 'array', autoSellRules: 'array' }
const STORAGE: Record<string, Kind> = { stacks: 'object', pieces: 'object' }
const CHARACTER: Record<string, Kind> = {
  id: 'string',
  name: 'string',
  gender: 'string',
  hair: 'object',
  job: 'string',
  baseLevel: 'number',
  jobLevel: 'number',
  baseExp: 'number',
  jobExp: 'number',
  stats: 'object',
  statPoints: 'number',
  skillPoints: 'number',
  skills: 'object',
  equipment: 'object',
  carried: 'object',
  ammo: 'numberOrNull',
  hp: 'number',
  sp: 'number',
  statuses: 'object',
  buildPlan: 'object',
  skillRules: 'array',
  restock: 'array',
  partyId: 'stringOrNull'
}
const STATS: Record<string, Kind> = { str: 'number', agi: 'number', vit: 'number', int: 'number', dex: 'number', luk: 'number' }
const PARTY: Record<string, Kind> = {
  id: 'string',
  name: 'string',
  members: 'array',
  targetMap: 'stringOrNull',
  town: 'string',
  location: 'string',
  activity: 'object',
  encounter: 'objectOrNull',
  wipeStreak: 'wholeMs',
  useKafra: 'boolean'
}
/** What a party can be doing, and the fields each kind must carry. */
const ACTIVITIES: Record<string, Record<string, Kind>> = {
  idle: {},
  fighting: { nextEncounterAtMs: 'numberOrNull' },
  resting: { sinceMs: 'number', nextTickAtMs: 'number' },
  travelling: { route: 'array', arriveAtMs: 'number', to: 'string' },
  restocking: { doneAtMs: 'number' },
  held: { reason: 'string' }
}
const STATUS: Record<string, Kind> = { endsAtMs: 'number', level: 'number' }
const ENCOUNTER: Record<string, Kind> = {
  startedAtMs: 'number',
  nowMs: 'number',
  players: 'array',
  monsters: 'array',
  next: 'object',
  damageBy: 'object',
  tankedBy: 'object'
}
const COMBATANT: Record<string, Kind> = {
  kind: 'string',
  id: 'string',
  level: 'number',
  hp: 'number',
  sp: 'number',
  maxHp: 'number',
  maxSp: 'number',
  stats: 'object',
  weapon: 'object',
  bonuses: 'object',
  statuses: 'object',
  attackersCount: 'number'
}
/** Fields a fighter of a fight begun in stage 4 may carry (`Combatant`); a fight saved before has none. */
const OPTIONAL_COMBATANT: Record<string, Kind> = { targetId: 'stringOrNull', provokedBy: 'string', approach: 'object', arrivesAtMs: 'wholeMs' }
/** The roll for monsters wandering in (`Encounter.joinCheck`, stage 4 Task 3): left out, or a time and a map. */
const JOIN_CHECK: Record<string, Kind> = { atMs: 'wholeMs', map: 'string' }
/** The boss of a hunt's fight (`Encounter.boss`, stage 6 Task 3): left out, or the spawn's key and the boss's fighter id. */
const BOSS_FIGHT: Record<string, Kind> = { key: 'string', monsterId: 'string' }
/** Party fields added in stage 4 that a party may lack (read as their default): `wipeFreeFightMs` (Task 4). */
const OPTIONAL_PARTY: Record<string, Kind> = { wipeFreeFightMs: 'wholeMs' }
/** Where a monster's walk began (`Combatant.approach`): a point in game time and a distance in cells. */
const APPROACH: Record<string, Kind> = { fromMs: 'wholeMs', cells: 'nonNegative' }

/** The first thing wrong with the shape of a save, as `path: what was expected`; null when nothing is. */
export function shapeProblem(save: unknown): string | null {
  return (
    fields(save, '', TOP) ??
    fields(get(save, 'nextIds'), 'nextIds', NEXT_IDS) ??
    fields(get(save, 'settings'), 'settings', SETTINGS) ??
    fields(get(save, 'account'), 'account', ACCOUNT) ??
    fields(get(get(save, 'account'), 'storage'), 'account.storage', STORAGE) ??
    autoSellRulesProblem(get(get(save, 'account'), 'autoSellRules'), 'account.autoSellRules') ??
    each(get(save, 'characters'), 'characters', characterProblem) ??
    each(get(save, 'parties'), 'parties', partyProblem) ??
    companionsProblem(save) ??
    bossTimersProblem(get(save, 'bosses'), 'bosses')
  )
}

function characterProblem(character: unknown, path: string, id: string): string | null {
  const problem =
    fields(character, path, CHARACTER) ??
    sameId(character, path, id) ??
    fields(get(character, 'stats'), `${path}.stats`, STATS) ??
    statusesProblem(get(character, 'statuses'), `${path}.statuses`)
  if (problem !== null) return problem
  const plan = buildPlanProblem(get(character, 'buildPlan'))
  if (plan !== null) return `${path}.buildPlan: ${plan}`
  const jobChange = jobChangeFieldsProblem(character as Record<string, unknown>, path)
  if (jobChange !== null) return jobChange
  const rules = skillRulesProblem(get(character, 'skillRules'))
  return rules === null ? null : `${path}.skillRules: ${rules}`
}

function statusesProblem(statuses: unknown, path: string): string | null {
  return each(statuses, path, (status, at) => fields(status, at, STATUS))
}

function activityProblem(activity: unknown, path: string): string | null {
  const kind = get(activity, 'kind')
  const spec = typeof kind === 'string' && Object.hasOwn(ACTIVITIES, kind) ? ACTIVITIES[kind] : undefined
  if (spec === undefined) return `${path}.kind: expected one of ${Object.keys(ACTIVITIES).join(', ')}, found ${describe(kind)}`
  const problem = fields(activity, path, spec)
  if (problem !== null) return problem
  if (kind === 'travelling') {
    if (get(activity, 'to') !== 'map' && get(activity, 'to') !== 'town') return `${path}.to: expected map or town`
    return list(get(activity, 'route'), `${path}.route`, (entry, at) => typeof entry === 'string' ? null : `${at}: expected text`)
  }
  if (kind === 'held' && get(activity, 'reason') !== 'wipes' && get(activity, 'reason') !== 'restockFailed') return `${path}.reason: expected wipes or restockFailed`
  return null
}

function partyProblem(party: unknown, path: string, id: string): string | null {
  const problem =
    fields(party, path, PARTY) ??
    sameId(party, path, id) ??
    optionalFields(party, path, OPTIONAL_PARTY) ??
    backgroundProblem(get(party, 'background'), `${path}.background`) ??
    bossOrderProblem(get(party, 'bossOrder'), `${path}.bossOrder`) ??
    activityProblem(get(party, 'activity'), `${path}.activity`) ??
    list(get(party, 'members'), `${path}.members`, (member, at) => (typeof member === 'string' ? null : `${at}: expected text, found ${describe(member)}`))
  const encounter = get(party, 'encounter')
  if (problem !== null || encounter === null) return problem
  const fighter = (value: unknown, at: string): string | null =>
    fields(value, at, COMBATANT) ??
    statusesProblem(get(value, 'statuses'), `${at}.statuses`) ??
    optionalFields(value, at, OPTIONAL_COMBATANT) ??
    (get(value, 'approach') === undefined ? null : fields(get(value, 'approach'), `${at}.approach`, APPROACH))
  return (
    fields(encounter, `${path}.encounter`, ENCOUNTER) ??
    list(get(encounter, 'players'), `${path}.encounter.players`, fighter) ??
    list(get(encounter, 'monsters'), `${path}.encounter.monsters`, fighter) ??
    livingAtKillProblem(get(encounter, 'livingAtKill'), `${path}.encounter.livingAtKill`) ??
    (get(encounter, 'joinCheck') === undefined ? null : fields(get(encounter, 'joinCheck'), `${path}.encounter.joinCheck`, JOIN_CHECK)) ??
    (get(encounter, 'boss') === undefined ? null : fields(get(encounter, 'boss'), `${path}.encounter.boss`, BOSS_FIGHT))
  )
}

/**
 * `Encounter.livingAtKill` (stage 4 Task 2): left out, or monster ids to lists of the character ids alive at that
 * kill. An entry marks the kill as paid (fight/damage.ts), so a damaged one could pay a kill twice or never.
 */
function livingAtKillProblem(record: unknown, path: string): string | null {
  if (record === undefined) return null
  if (!isObject(record)) return `${path}: expected an object, found ${describe(record)}`
  return each(record, path, (ids, at) => {
    if (!Array.isArray(ids)) return `${at}: expected a list, found ${describe(ids)}`
    return list(ids, at, (id, idAt) => (typeof id === 'string' ? null : `${idAt}: expected text, found ${describe(id)}`))
  })
}

/** Checks that `value` is an object and that each field named in `spec` is of its kind. */
function fields(value: unknown, path: string, spec: Record<string, Kind>): string | null {
  if (!isObject(value)) return `${path === '' ? 'the save' : path}: expected an object, found ${describe(value)}`
  for (const [name, kind] of Object.entries(spec)) {
    const check = CHECKS[kind]
    if (!check.test(value[name])) return `${path === '' ? name : `${path}.${name}`}: expected ${check.label}, found ${describe(value[name])}`
  }
  return null
}

/** Like `fields`, for fields that may be left out: each one present must be of its kind. */
function optionalFields(value: unknown, path: string, spec: Record<string, Kind>): string | null {
  for (const [name, kind] of Object.entries(spec)) {
    const found = get(value, name)
    if (found === undefined) continue
    const check = CHECKS[kind]
    if (!check.test(found)) return `${path}.${name}: expected ${check.label}, found ${describe(found)}`
  }
  return null
}

/** A character or party is stored under its own id. */
function sameId(value: unknown, path: string, id: string): string | null {
  return get(value, 'id') === id ? null : `${path}.id: expected "${id}", the key it is stored under, found ${describe(get(value, 'id'))}`
}

/** Runs a check on every entry of a record that is already known to be an object. */
function each(record: unknown, path: string, check: (value: unknown, path: string, key: string) => string | null): string | null {
  for (const [key, value] of Object.entries(record as Record<string, unknown>)) {
    const problem = check(value, `${path}.${key}`, key)
    if (problem !== null) return problem
  }
  return null
}

/** Runs a check on every entry of a list that is already known to be one. */
function list(values: unknown, path: string, check: (value: unknown, path: string) => string | null): string | null {
  for (const [index, value] of (values as unknown[]).entries()) {
    const problem = check(value, `${path}[${index}]`)
    if (problem !== null) return problem
  }
  return null
}

/** A field of a value that is already known to be an object. */
function get(value: unknown, name: string): unknown {
  return (value as Record<string, unknown>)[name]
}

function describe(value: unknown): string {
  if (value === undefined) return 'nothing'
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'a list'
  return typeof value === 'object' ? 'an object' : `${typeof value} ${JSON.stringify(value)}`
}
