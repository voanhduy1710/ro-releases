import { parseArgs } from 'node:util'
import { STATS } from '@ro-idle/game-data'
import type { Stat } from '@ro-idle/game-data'

/** A request the simulator refuses; the message is one plain-English line for the person at the keyboard. */
export class SimError extends Error {}

export type SimOptions = {
  job: string
  baseLevel: number
  /** Left out: scaled from the base level (the job's highest job level at base level 99). */
  jobLevel: number | undefined
  /** Final values of the raised stats (before job and gear bonuses); stats not named stay 1. */
  stats: Partial<Record<Stat, number>>
  /** Internal name (Aegis name) of the weapon. */
  weapon: string | undefined
  refine: number
  /** Internal names of any other gear, including the ammunition to shoot. */
  armor: string[]
  /** Internal skill names to levels, set without spending points. */
  skills: Record<string, number>
  /** The rule list as text; see `RULES_HELP` in rules.ts. Empty for none. */
  rules: string
  /** Internal item names to the amount carried into the field. */
  carry: Record<string, number>
  /** The restock list: internal item names to the amount to carry; topped up in town. */
  restock: Record<string, number>
  /** Zeny in the purse at the start. */
  zeny: number
  map: string
  hours: number
  seed: number
  expRate: number
  dropRate: number
  /**
   * Path of a party file (`--party`): a JSON object `{ "members": [ {...}, ... ] }` whose members each hold the
   * character options of the command line without their dashes (`{ "job": "Knight", "level": 60, "weapon":
   * "Claymore", "rules": "..." }`). The map, hours, seed, rates and zeny come from the command line. Undefined
   * for a run of one character.
   */
  party: string | undefined
}

export const USAGE =
  'Usage: pnpm sim --job Knight --level 70 --stats str=80,agi=60,dex=40 --weapon Blade_ --refine 7 --map in_sphinx4 ' +
  '--hours 8 [--seed 1] [--joblevel N] [--armor Name,Name] [--exp-rate 100] [--drop-rate 100] ' +
  '[--skills SM_BASH=10,SM_RECOVERY=5] [--carry Red_Potion=50] [--restock Red_Potion=50] [--zeny 10000] ' +
  '[--rules "hp<40:item=Red_Potion;sp<15:sit;always:skill=SM_BASH"]. The party starts in Prontera and walks to the map. ' +
  'A party: pnpm sim --party party.json --map pay_dun00 --hours 8, the file holding {"members": [{"job": "Knight", "level": 60, ...}, ...]}. ' +
  'Speed of the offline catch-up: pnpm sim bench-catchup.'

/** The character options a party file's member may hold (the command line's, without dashes). */
export const MEMBER_OPTIONS = ['job', 'level', 'stats', 'weapon', 'refine', 'joblevel', 'armor', 'skills', 'rules', 'carry', 'restock'] as const

/**
 * Reads the members of a party file (its text) into options, one per member. Each member's fields become command
 * line options and go through `parseOptions` with the shared ones (`--map`, `--hours` …) of `shared`.
 */
export function parsePartyFile(text: string, shared: SimOptions): SimOptions[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new SimError(`The party file is not JSON: ${(error as Error).message}`)
  }
  const members = (parsed as { members?: unknown } | null)?.members
  if (!Array.isArray(members) || members.length === 0) throw new SimError('The party file needs "members": a list of 1 to 12 characters.')
  return members.map((member, index) => {
    if (typeof member !== 'object' || member === null) throw new SimError(`Member ${index + 1} of the party file is not an object.`)
    const argv: string[] = []
    for (const [name, value] of Object.entries(member as Record<string, unknown>)) {
      if (!(MEMBER_OPTIONS as readonly string[]).includes(name)) throw new SimError(`Member ${index + 1}: unknown field "${name}"; use ${MEMBER_OPTIONS.join(', ')}.`)
      argv.push(`--${name}`, String(value))
    }
    const own = parseOptions([...argv, '--map', shared.map])
    return { ...own, hours: shared.hours, seed: shared.seed, expRate: shared.expRate, dropRate: shared.dropRate, zeny: shared.zeny, party: shared.party }
  })
}

function whole(name: string, text: string | undefined, fallback?: number): number {
  if (text === undefined) {
    if (fallback === undefined) throw new SimError(`--${name} is required. ${USAGE}`)
    return fallback
  }
  const value = Number(text)
  if (!Number.isInteger(value)) throw new SimError(`--${name} must be a whole number, not "${text}".`)
  return value
}

function parseStats(text: string | undefined): Partial<Record<Stat, number>> {
  const stats: Partial<Record<Stat, number>> = {}
  for (const part of (text ?? '').split(',').filter((p) => p !== '')) {
    const [name, value] = part.split('=')
    const stat = STATS.find((s) => s === name?.toLowerCase())
    if (stat === undefined) throw new SimError(`Unknown stat "${name ?? ''}" in --stats; use ${STATS.join(', ')}.`)
    stats[stat] = whole(`stats ${stat}`, value)
  }
  return stats
}

const names = (text: string | undefined): string[] => (text ?? '').split(',').filter((n) => n !== '')

/** Reads `Name=number,Name=number`. */
function amounts(option: string, text: string | undefined): Record<string, number> {
  const result: Record<string, number> = {}
  for (const part of names(text)) {
    const [name, value] = part.split('=')
    if (name === undefined || name === '') throw new SimError(`--${option} needs Name=number pairs, not "${part}".`)
    result[name] = whole(`${option} ${name}`, value)
  }
  return result
}

/** Reads the command line into options; throws `SimError` for anything missing or not a number. */
export function parseOptions(argv: string[]): SimOptions {
  let values: Record<string, string | undefined>
  try {
    values = parseArgs({
      args: argv,
      strict: true,
      options: Object.fromEntries(
        ['job', 'level', 'stats', 'weapon', 'refine', 'map', 'hours', 'seed', 'joblevel', 'armor', 'exp-rate', 'drop-rate', 'skills', 'rules', 'carry', 'restock', 'zeny', 'party'].map(
          (name) => [name, { type: 'string' as const }]
        )
      )
    }).values
  } catch (error) {
    throw new SimError(`${(error as Error).message}. ${USAGE}`)
  }
  const party = values.party
  // With a party file the characters come from the file; the command line only needs the map.
  const job = values.job ?? (party === undefined ? undefined : '')
  const map = values.map
  if (job === undefined || map === undefined) throw new SimError(`--job and --map are required. ${USAGE}`)
  const hours = whole('hours', values.hours, 8)
  if (hours < 1) throw new SimError('--hours must be at least 1.')
  return {
    party,
    job,
    baseLevel: party !== undefined && values.level === undefined ? 1 : whole('level', values.level),
    jobLevel: values.joblevel === undefined ? undefined : whole('joblevel', values.joblevel),
    stats: parseStats(values.stats),
    weapon: values.weapon,
    refine: whole('refine', values.refine, 0),
    armor: names(values.armor),
    skills: amounts('skills', values.skills),
    rules: values.rules ?? '',
    carry: amounts('carry', values.carry),
    restock: amounts('restock', values.restock),
    zeny: whole('zeny', values.zeny, 0),
    map,
    hours,
    seed: whole('seed', values.seed, 1),
    expRate: whole('exp-rate', values['exp-rate'], 100),
    dropRate: whole('drop-rate', values['drop-rate'], 100)
  }
}
