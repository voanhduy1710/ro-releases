import { difficultyOn, type Difficulty } from '../map/map-rows.ts'
import { REBIRTH_JOB, TRAINING_GROUND, farmSpots, jobChangeRows, jobChangeTable, jobGuild, shopTowns, type Character, type Command, type GameData, type GameState, type JobChangeOffer, type JobChangeShortfall } from '@ro-idle/game-core'

/** Basic Skill's id (reference db/pre-re/skill_db.yml:147, NV_BASIC is skill 1). */
const NV_BASIC = 1

/** Game time as "3 h 12 min" (whole minutes, rounded down; under a minute reads "under 1 min"). */
export function waitText(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  if (minutes === 0) return 'under 1 min'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** The line Status shows while a job change waits; null when none does. */
export function waitingLine(character: Character, clockMs: number, data: GameData): string | null {
  const change = character.jobChange ?? null
  if (change === null) return null
  const job = data.job(change.toJob)?.displayName ?? change.toJob
  return `Becoming ${job}: ready in ${waitText(change.readyAtMs - clockMs)}. Away from any party until then.`
}

/**
 * What a job change asks for, one line each, with what the storage holds (`jobChangeRows` says what is short; an
 * item that is not short is held in full).
 */
export function requirementLines(character: Character, toJob: string, state: GameState, data: GameData): string[] {
  const offer = jobChangeRows(character, data, state).find((candidate) => candidate.row.toJob === toJob)
  const row = offer?.row ?? jobChangeTable(data).find((candidate) => candidate.toJob === toJob)
  if (row === undefined) return []
  const lines: string[] = []
  if (row.minBaseLevel > 1) lines.push(`Base level ${row.minBaseLevel}`)
  lines.push(`Job level ${row.minJobLevel}, every skill point spent`)
  for (const need of row.items) {
    const short = offer?.missing.find((line) => line.kind === 'item' && line.itemId === need.itemId)
    const have = offer === undefined ? 0 : short?.kind === 'item' ? short.have : need.amount
    lines.push(`${need.amount} ${data.item(need.itemId)?.name ?? `item ${need.itemId}`} (${Math.min(have, need.amount)}/${need.amount})`)
  }
  if (row.zeny > 0) lines.push(`${row.zeny.toLocaleString('en-US')} zeny`)
  lines.push(row.waitMs > 0 ? `Then wait ${waitText(row.waitMs)}` : 'No wait')
  return lines
}

/** The command that starts the change: Rebirth for High Novice, `startJobChange` for the rest. */
export function startCommand(characterId: string, toJob: string): Command {
  return toJob === REBIRTH_JOB ? { kind: 'rebirth', characterId } : { kind: 'startJobChange', characterId, toJob }
}

/** One line of a card's checklist: what is asked, what the character has, and whether that is enough. */
export interface CheckRow {
  key: string
  label: string
  have: string
  need: string
  ok: boolean
  /** Set for a hand-in item, so the card can draw its icon. */
  itemId?: number
}

/** The checklist of an offer: levels, skill points, hand-in items and zeny, each with have / need. */
export function checklist(character: Character, offer: JobChangeOffer, data: GameData, state: Pick<GameState, 'account'>): CheckRow[] {
  const { row, missing } = offer
  const short = (kind: JobChangeShortfall['kind']) => missing.some((line) => line.kind === kind)
  const rows: CheckRow[] = []
  if (row.minBaseLevel > 1) rows.push({ key: 'base', label: 'Base level', have: String(character.baseLevel), need: String(row.minBaseLevel), ok: !short('baseLevel') })
  rows.push({ key: 'job', label: 'Job level', have: String(character.jobLevel), need: String(row.minJobLevel), ok: !short('jobLevel') })
  // Leaving Novice (or Novice High) also needs Basic Skill 9 (F_CanChangeJob, npc/other/Global_Functions.txt:627).
  if (data.job(row.fromJob)?.stage === 'novice') {
    const basic = missing.find((line) => line.kind === 'basicSkill')
    const need = basic?.kind === 'basicSkill' ? basic.need : 9
    rows.push({ key: 'basic', label: 'Basic Skill level', have: String(character.skills[NV_BASIC] ?? 0), need: String(need), ok: basic === undefined })
  }
  if (row.toJob === REBIRTH_JOB) {
    rows.push({ key: 'second', label: `A 2nd job (${data.job(character.job)?.displayName ?? character.job})`, have: 'yes', need: 'yes', ok: true })
  } else {
    rows.push({ key: 'sp', label: 'Skill points left', have: String(character.skillPoints), need: '0', ok: !short('skillPoints') })
  }
  for (const need of row.items) {
    const line = missing.find((m) => m.kind === 'item' && m.itemId === need.itemId)
    const have = line?.kind === 'item' ? line.have : need.amount
    rows.push({ key: `item${need.itemId}`, label: data.item(need.itemId)?.name ?? `item ${need.itemId}`, have: String(have), need: String(need.amount), ok: line === undefined, itemId: need.itemId })
  }
  if (row.zeny > 0) {
    rows.push({ key: 'zeny', label: 'Zeny', have: state.account.zeny.toLocaleString('en-US'), need: row.zeny.toLocaleString('en-US'), ok: !short('zeny') })
  }
  return rows
}

/** "2 of 5 done": how many checklist lines are met. */
export function doneText(rows: readonly { ok: boolean }[]): string {
  return `${rows.filter((row) => row.ok).length} of ${rows.length} done`
}

const SAFETY: Record<Difficulty, number> = { easy: 0, fair: 1, hard: 2, deadly: 3 }

/** Farm spots with the easiest one for the leader first, unknown last; spots of one difficulty keep their order. */
export function safestFirst<T extends { difficulty: Difficulty | null }>(spots: readonly T[]): T[] {
  const rank = (spot: T): number => (spot.difficulty === null ? 4 : SAFETY[spot.difficulty])
  return spots.map((spot, index) => ({ spot, index })).sort((a, b) => rank(a.spot) - rank(b.spot) || a.index - b.index).map((entry) => entry.spot)
}

/** "Missing: Moth Dust ×3" for the hand-in items and zeny still short; null when none is. */
export function missingText(offer: JobChangeOffer, data: GameData): string | null {
  const parts: string[] = []
  for (const line of offer.missing) {
    if (line.kind === 'item') parts.push(`${data.item(line.itemId)?.name ?? `item ${line.itemId}`} ×${line.need - line.have}`)
    else if (line.kind === 'zeny') parts.push(`${(line.need - line.have).toLocaleString('en-US')} zeny`)
  }
  return parts.length === 0 ? null : `Missing: ${parts.join(', ')}`
}

/** Where to get one hand-in item (owner 2026-11-30, point 7): the best maps to farm, then the towns that sell it. */
export interface ItemHint {
  farm: { map: string; name: string; chance: string; difficulty: Difficulty | null }[]
  shops: string[]
  training: string | null
}

/** The chance per monster met, out of 10,000, as "12.5%" (at most two decimals, none when whole). */
export function chanceText(perTenThousand: number): string {
  const whole = Math.floor(perTenThousand / 100)
  const rest = perTenThousand % 100
  if (rest === 0) return `${whole}%`
  return `${whole}.${String(rest).padStart(2, '0').replace(/0$/, '')}%`
}

/** The hint for an item, the maps a party standing on `from` can reach only (`farmSpots`). */
export function itemHint(data: GameData, itemId: number, from: string | undefined, mapName: (map: string) => string, leaderLevel = 1, maps = 2): ItemHint {
  // Every reachable spot, so an easy one with a low chance still shows; ties keep the chance order.
  const spots = farmSpots(data, itemId, from, Infinity).map((spot) => ({ map: spot.map, name: mapName(spot.map), chance: chanceText(spot.perTenThousand), difficulty: difficultyOn(data, spot.map, leaderLevel) }))
  return {
    farm: safestFirst(spots).slice(0, maps),
    shops: shopTowns(data, itemId).map(mapName),
    // Only while the party is still there: the training grounds are left for good.
    training: from?.startsWith('new_1-') === true && data.spawnsOn(TRAINING_GROUND.map).some((spawn) => data.mob(spawn.mobId)?.drops.some((drop) => drop.itemId === itemId && drop.rate > 0))
      ? `Drops in ${mapName(TRAINING_GROUND.map)} (Novice training ground; collect before leaving).`
      : null
  }
}

/** The jobs a character can choose to work toward, with the town of each guild (`chooseJob`). */
export function jobChoices(character: Character, data: GameData, mapName: (map: string) => string): { toJob: string; name: string; town: string; townName: string }[] {
  return jobChangeRows(character, data)
    .filter((offer) => !offer.missing.some((line) => line.kind === 'gender' || line.kind === 'rebirthPath'))
    .flatMap((offer) => {
      const guild = jobGuild(offer.row.toJob, data)
      if (guild === undefined) return []
      return [{ toJob: offer.row.toJob, name: data.job(offer.row.toJob)?.displayName ?? offer.row.toJob, town: guild.town, townName: mapName(guild.town) }]
    })
}

/** Game time of day for a clock value, as "day 3, 18:02". */
export function gameTimeText(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  const day = Math.floor(minutes / 1440) + 1
  const rest = minutes % 1440
  return `day ${day}, ${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}`
}
