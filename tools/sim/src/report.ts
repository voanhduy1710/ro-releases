import type { GameData, GameEvent } from '@ro-idle/game-core'

/** Every number of a run, as plain data: this is what the stable-report test compares, not the printed text. */
export type ReportNumbers = {
  hours: number
  map: string
  derived: { maxHp: number; baseAtk: number; weaponAtk: number; hit: number; flee: number; aspd: number; def: number; def2: number }
  fights: number
  won: number
  lost: number
  timedOut: number
  kills: number
  deaths: number
  /** Exp gained, before deaths took some away. */
  baseExp: number
  jobExp: number
  baseExpLost: number
  jobExpLost: number
  baseLevelsGained: number
  jobLevelsGained: number
  /** Hours to the next base level at the net exp pace of this run; null when the pace is not above zero or the level is the highest. */
  hoursToNextBaseLevel: number | null
  /** Share of the fights each monster appeared in, in percent, highest first. */
  monsters: { name: string; fights: number; percent: number }[]
  /** Items dropped, most first. */
  drops: { name: string; amount: number }[]
  fightingMs: number
  /** Time spent sitting between fights. */
  restingMs: number
  searchingMs: number
  /** Skill uses, most first. */
  skills: { name: string; uses: number }[]
  /** Casts broken by a hit. */
  castsBroken: number
  /** Items used, most first, and how many of each the character still carries. */
  items: { name: string; used: number; left: number }[]
  /** Times the party sat down. */
  rests: number
}

export type ReportInput = {
  data: GameData
  map: string
  hours: number
  events: GameEvent[]
  characterId: string
  derived: ReportNumbers['derived']
  baseLevelsGained: number
  jobLevelsGained: number
  /** Exp still missing for the next base level at the end; null at the highest level. */
  baseExpMissing: number | null
  /** What the character carries at the end: item id to amount. */
  carried: Record<number, number>
}

const HOUR_MS = 3_600_000
const TOP_DROPS = 15

/** Works every figure of the report out of the events and the before/after differences the caller measured. */
export function summarize(input: ReportInput): ReportNumbers {
  const { data, events, characterId } = input
  const totalMs = input.hours * HOUR_MS
  let won = 0, lost = 0, timedOut = 0, kills = 0, deaths = 0
  let baseExp = 0, jobExp = 0, baseExpLost = 0, jobExpLost = 0
  let fightingMs = 0
  let restingMs = 0
  let startedAt: number | null = null
  let satAt: number | null = null
  let started = 0
  let rests = 0
  let castsBroken = 0
  const skillUses = new Map<number, number>()
  const itemUses = new Map<number, number>()
  const monsterFights = new Map<number, number>()
  const dropped = new Map<number, number>()

  for (const event of events) {
    switch (event.kind) {
      case 'encounterStart':
        startedAt = event.atMs
        started++
        for (const mobId of new Set(event.monsters.map((m) => m.mobId))) monsterFights.set(mobId, (monsterFights.get(mobId) ?? 0) + 1)
        break
      case 'encounterEnd':
        if (startedAt !== null) fightingMs += event.atMs - startedAt
        startedAt = null
        if (event.result === 'playersWon') won++
        else if (event.result === 'playersDead') lost++
        else timedOut++
        break
      case 'death':
        if (event.id === characterId) deaths++
        else kills++
        break
      case 'exp':
        baseExp += event.base
        jobExp += event.job
        break
      case 'expLoss':
        baseExpLost += event.base
        jobExpLost += event.job
        break
      case 'drop':
        dropped.set(event.itemId, (dropped.get(event.itemId) ?? 0) + event.amount)
        break
      case 'skillUsed':
        skillUses.set(event.skillId, (skillUses.get(event.skillId) ?? 0) + 1)
        break
      case 'castCancel':
        castsBroken++
        break
      case 'itemUsed':
        itemUses.set(event.itemId, (itemUses.get(event.itemId) ?? 0) + 1)
        break
      case 'sat':
        satAt = event.atMs
        rests++
        break
      case 'stood':
        if (satAt !== null) restingMs += event.atMs - satAt
        satAt = null
        break
      default:
        break
    }
  }
  // A fight still going at the end of the run counts as fighting time up to the end.
  if (startedAt !== null) fightingMs += totalMs - startedAt
  if (satAt !== null) restingMs += totalMs - satAt

  const fights = won + lost + timedOut
  const monsters = [...monsterFights.entries()]
    .map(([mobId, count]) => ({ name: data.mob(mobId)?.name ?? `mob ${mobId}`, fights: count, percent: (count * 100) / Math.max(1, started) }))
    .sort((a, b) => b.fights - a.fights)
  const drops = [...dropped.entries()]
    .map(([itemId, amount]) => ({ name: data.item(itemId)?.name ?? `item ${itemId}`, amount }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
    .slice(0, TOP_DROPS)

  // Deaths take exp back, so the pace toward the next level is the net gain.
  const netBaseExpPerHour = (baseExp - baseExpLost) / input.hours
  return {
    hours: input.hours,
    map: input.map,
    derived: input.derived,
    fights, won, lost, timedOut, kills, deaths,
    baseExp, jobExp, baseExpLost, jobExpLost,
    baseLevelsGained: input.baseLevelsGained,
    jobLevelsGained: input.jobLevelsGained,
    hoursToNextBaseLevel: input.baseExpMissing === null || netBaseExpPerHour <= 0 ? null : input.baseExpMissing / netBaseExpPerHour,
    monsters, drops,
    fightingMs,
    restingMs,
    searchingMs: Math.max(0, totalMs - fightingMs - restingMs),
    skills: [...skillUses.entries()]
      .map(([skillId, uses]) => ({ name: data.skill(skillId)?.name ?? `skill ${skillId}`, uses }))
      .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)),
    castsBroken,
    items: [...new Set([...itemUses.keys(), ...Object.keys(input.carried).map(Number)])]
      .map((itemId) => ({ name: data.item(itemId)?.name ?? `item ${itemId}`, used: itemUses.get(itemId) ?? 0, left: input.carried[itemId] ?? 0 }))
      .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
    rests
  }
}

const n = (value: number): string => Math.round(value).toLocaleString('en-US')
const perHour = (value: number, hours: number): string => n(value / hours)

/** The printed report. `calcMs` is how long the calculation took on the caller's clock. */
export function formatReport(r: ReportNumbers, calcMs: number): string {
  const d = r.derived
  const total = r.fightingMs + r.restingMs + r.searchingMs
  const pct = (part: number): string => `${((part * 100) / Math.max(1, total)).toFixed(1)}%`
  const lines = [
    `Character: HP ${n(d.maxHp)}  ATK ${n(d.baseAtk)}+${n(d.weaponAtk)}  HIT ${n(d.hit)}  FLEE ${n(d.flee)}  ASPD ${d.aspd}  DEF ${n(d.def)}+${n(d.def2)}`,
    `Map ${r.map}, ${r.hours} hours of game time`,
    '',
    `Fights ${n(r.fights)} (won ${n(r.won)}, lost ${n(r.lost)}, timed out ${n(r.timedOut)})`,
    `Kills per hour ${perHour(r.kills, r.hours)}   (${n(r.kills)} in total)`,
    `Deaths ${n(r.deaths)}`,
    `Base exp per hour ${perHour(r.baseExp, r.hours)}, job exp per hour ${perHour(r.jobExp, r.hours)}` +
      (r.deaths > 0 ? `   (deaths cost ${n(r.baseExpLost)} base and ${n(r.jobExpLost)} job exp in total)` : ''),
    `Levels gained: base ${r.baseLevelsGained}, job ${r.jobLevelsGained}`,
    `Hours to the next base level at the end: ${r.hoursToNextBaseLevel === null ? 'never at this rate' : r.hoursToNextBaseLevel.toFixed(1)}`,
    `Time fighting ${pct(r.fightingMs)}, resting ${pct(r.restingMs)} (sat down ${n(r.rests)} times), searching ${pct(r.searchingMs)}`,
    `Average fight ${r.fights === 0 ? 0 : (r.fightingMs / r.fights / 1000).toFixed(1)} s`,
    ...(r.skills.length === 0
      ? []
      : ['', 'Skills used:', ...r.skills.map((s) => `  ${s.name.padEnd(28)} ${n(s.uses).padStart(8)}`), `  casts broken by a hit       ${n(r.castsBroken).padStart(8)}`]),
    ...(r.items.length === 0
      ? []
      : ['', 'Items used (and still carried at the end):', ...r.items.map((i) => `  ${i.name.padEnd(28)} ${n(i.used).padStart(8)}   (${n(i.left)} left)`)]),
    '',
    'Monsters (share of the fights they appeared in):',
    ...r.monsters.map((m) => `  ${m.name.padEnd(22)} ${m.percent.toFixed(1).padStart(5)}%  ${n(m.fights).padStart(7)} fights`),
    '',
    'Top drops:',
    ...(r.drops.length === 0 ? ['  none'] : r.drops.map((drop) => `  ${drop.name.padEnd(28)} ${n(drop.amount).padStart(8)}`)),
    '',
    `Calculation took ${Math.round(calcMs)} ms`
  ]
  return lines.join('\n')
}
