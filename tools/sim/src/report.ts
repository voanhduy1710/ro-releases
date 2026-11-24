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
  /** Time on the road between the town and the map. */
  travellingMs: number
  /** Time in town: being served, or waiting there because a restock failed. */
  inTownMs: number
  /** Trips to town because a restock item ran out, and wipes (the whole party died; it is in town at once). */
  tripsToRestock: number
  tripsAfterDeath: number
  /** Monsters that joined fights under way (stage 4 Task 3), and the mean number of monsters per fight started. */
  joined: number
  monstersPerFight: number
  /** Times the party was held in town after three wipes in a row. */
  holds: number
  /** Times a restock left the party waiting in town. */
  restocksFailed: number
  /** What the party is doing when the run ends. */
  endsAs: string
  zenyAtStart: number
  zenyAtEnd: number
  /** Zeny paid to shops by restocking. */
  zenySpent: number
  /** Zeny paid for Kafra teleports on the trips. */
  zenyOnKafra: number
  /** Items restocking bought from shops, and took out of the storage. */
  boughtFromShops: number
  takenFromStorage: number
  /** Zeny the loot left in the storage brought when sold to an NPC after the run. */
  lootZeny: number
  /** Skill uses, most first. */
  skills: { name: string; uses: number }[]
  /** Casts broken by a hit. */
  castsBroken: number
  /** Items used, most first, and how many of each the character still carries. */
  items: { name: string; used: number; left: number }[]
  /** Times the party sat down. */
  rests: number
  /** A party run (`--party`): each member's exp (gained, before deaths took some away), deaths and levels. */
  members?: MemberNumbers[]
}

export type MemberNumbers = {
  id: string
  job: string
  levelAtStart: number
  levelAtEnd: number
  baseExp: number
  jobExp: number
  deaths: number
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
  /** What the character carries at the end - in a party run, every member together: item id to amount. */
  carried: Record<number, number>
  /** True when the run begins with the party being served in town. */
  startsInTown: boolean
  endsAs: string
  zenyAtStart: number
  zenyAtEnd: number
  lootZeny: number
  /** A party run: its members in order. Their deaths count as deaths, not kills. */
  members?: { id: string; job: string; levelAtStart: number; levelAtEnd: number }[]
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
  let travellingMs = 0
  let inTownMs = 0
  let inTownSince: number | null = input.startsInTown ? 0 : null
  let tripsToRestock = 0
  let tripsAfterDeath = 0
  let restocksFailed = 0
  let joined = 0
  let fightMonsters = 0
  const inFight = new Map<string, Set<string>>()
  let holds = 0
  let zenySpent = 0
  let zenyOnKafra = 0
  let boughtFromShops = 0
  let takenFromStorage = 0
  const skillUses = new Map<number, number>()
  const itemUses = new Map<number, number>()
  const monsterFights = new Map<number, number>()
  const dropped = new Map<number, number>()
  const memberIds = new Set((input.members ?? []).map((member) => member.id))
  memberIds.add(characterId)
  const perMember = new Map<string, { baseExp: number; jobExp: number; deaths: number }>()
  const tallyOf = (id: string) => {
    let tally = perMember.get(id)
    if (tally === undefined) perMember.set(id, (tally = { baseExp: 0, jobExp: 0, deaths: 0 }))
    return tally
  }

  for (const event of events) {
    switch (event.kind) {
      case 'encounterStart':
        startedAt = event.atMs
        started++
        fightMonsters += event.monsters.length
        inFight.set(event.partyId, new Set(event.monsters.map((m) => m.id)))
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
        if (memberIds.has(event.id)) {
          deaths++
          tallyOf(event.id).deaths++
        } else kills++
        break
      case 'exp':
        baseExp += event.base
        jobExp += event.job
        tallyOf(event.characterId).baseExp += event.base
        tallyOf(event.characterId).jobExp += event.job
        break
      case 'expLoss':
        baseExpLost += event.base
        jobExpLost += event.job
        break
      case 'drop':
        dropped.set(event.itemId, (dropped.get(event.itemId) ?? 0) + event.amount)
        break
      case 'skillUsed':
        // Monsters cast too (stage 5 Task 12); the report counts the party members' own skills.
        if (memberIds.has(event.sourceId)) skillUses.set(event.skillId, (skillUses.get(event.skillId) ?? 0) + 1)
        break
      case 'castCancel':
        if (memberIds.has(event.sourceId)) castsBroken++
        break
      case 'itemUsed':
        itemUses.set(event.itemId, (itemUses.get(event.itemId) ?? 0) + 1)
        break
      case 'sat':
        // Every member who sits reports it; the party sits down once.
        if (satAt === null) rests++
        satAt = event.atMs
        break
      case 'stood':
        if (satAt !== null) restingMs += event.atMs - satAt
        satAt = null
        break
      case 'travelStarted':
        if (inTownSince !== null) inTownMs += event.atMs - inTownSince
        inTownSince = null
        // A trip still under way at the end of the run counts up to the end.
        travellingMs += Math.min(event.arriveAtMs, totalMs) - event.atMs
        zenyOnKafra += event.zeny
        if (event.reason === 'restock') tripsToRestock++
        if (event.reason === 'death') tripsAfterDeath++
        break
      case 'arrived':
        if (event.at === 'town') inTownSince = event.atMs
        break
      case 'restocked':
        zenySpent += event.zenySpent
        for (const line of event.bought) {
          boughtFromShops += line.fromShop
          takenFromStorage += line.fromStorage
        }
        break
      case 'restockFailed':
        restocksFailed++
        break
      case 'monsterJoined':
        joined++
        // A fight begun by a rest ambush lists its joiners in `encounterStart` already: each monster counts once.
        if (!(inFight.get(event.partyId ?? '')?.has(event.combatantId) ?? false)) fightMonsters++
        inFight.get(event.partyId ?? '')?.add(event.combatantId)
        break
      case 'partyWiped':
        // The party is in its town at once (stage 4 Task 4): no trip, the time in town starts now.
        tripsAfterDeath++
        inTownSince = event.atMs
        break
      case 'partyHeld':
        holds++
        break
      default:
        break
    }
  }
  // A fight still going at the end of the run counts as fighting time up to the end.
  if (startedAt !== null) fightingMs += totalMs - startedAt
  if (satAt !== null) restingMs += totalMs - satAt
  if (inTownSince !== null) inTownMs += totalMs - inTownSince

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
    searchingMs: Math.max(0, totalMs - fightingMs - restingMs - travellingMs - inTownMs),
    travellingMs,
    inTownMs,
    tripsToRestock,
    tripsAfterDeath,
    joined,
    monstersPerFight: started === 0 ? 0 : fightMonsters / started,
    holds,
    restocksFailed,
    endsAs: input.endsAs,
    zenyAtStart: input.zenyAtStart,
    zenyAtEnd: input.zenyAtEnd,
    zenySpent,
    zenyOnKafra,
    boughtFromShops,
    takenFromStorage,
    lootZeny: input.lootZeny,
    skills: [...skillUses.entries()]
      .map(([skillId, uses]) => ({ name: data.skill(skillId)?.name ?? `skill ${skillId}`, uses }))
      .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)),
    castsBroken,
    items: [...new Set([...itemUses.keys(), ...Object.keys(input.carried).map(Number)])]
      .map((itemId) => ({ name: data.item(itemId)?.name ?? `item ${itemId}`, used: itemUses.get(itemId) ?? 0, left: input.carried[itemId] ?? 0 }))
      .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
    rests,
    ...(input.members === undefined
      ? {}
      : { members: input.members.map((member) => ({ ...member, ...(perMember.get(member.id) ?? { baseExp: 0, jobExp: 0, deaths: 0 }) })) })
  }
}

const n = (value: number): string => Math.round(value).toLocaleString('en-US')
const perHour = (value: number, hours: number): string => n(value / hours)

/** The printed report. `calcMs` is how long the calculation took on the caller's clock. */
export function formatReport(r: ReportNumbers, calcMs: number): string {
  const d = r.derived
  const total = r.fightingMs + r.restingMs + r.searchingMs + r.travellingMs + r.inTownMs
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
    `Time fighting ${pct(r.fightingMs)}, resting ${pct(r.restingMs)} (sat down ${n(r.rests)} times), searching ${pct(r.searchingMs)}, ` +
      `travelling ${pct(r.travellingMs)}, in town ${pct(r.inTownMs)}`,
    `Monsters per fight ${r.monstersPerFight.toFixed(2)}   (${n(r.joined)} joined fights under way)`,
    `Trips to town: ${n(r.tripsToRestock)} to restock, ${n(r.tripsAfterDeath)} after a wipe` +
      (r.holds > 0 ? `; held ${n(r.holds)} times after three wipes in a row` : '') +
      (r.restocksFailed > 0 ? `; ${n(r.restocksFailed)} restocks failed` : '') +
      `. At the end the party is ${r.endsAs}.`,
    `Zeny: ${n(r.zenyAtStart)} at the start, ${n(r.zenySpent)} spent restocking (${n(r.boughtFromShops)} items bought, ${n(r.takenFromStorage)} taken from storage) and ${n(r.zenyOnKafra)} on Kafra teleports, ` +
      `${n(r.zenyAtEnd)} left; the loot sells for ${n(r.lootZeny)}`,
    `Average fight ${r.fights === 0 ? 0 : (r.fightingMs / r.fights / 1000).toFixed(1)} s`,
    ...(r.members === undefined
      ? []
      : [
          '',
          'Members (exp per hour, before deaths):',
          ...r.members.map(
            (m) =>
              `  ${m.id.padEnd(4)} ${m.job.padEnd(14)} level ${m.levelAtStart} -> ${m.levelAtEnd}   base ${perHour(m.baseExp, r.hours).padStart(9)}/h   ` +
              `job ${perHour(m.jobExp, r.hours).padStart(9)}/h   deaths ${n(m.deaths)}`
          )
        ]),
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
