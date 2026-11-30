import type { CatchUpAlertKind, CatchUpSummary, CharacterId, GameData, GameState, LevelUpLine, PartyId, PartySummary } from '@ro-idle/game-core'
import { REBIRTH_JOB } from '@ro-idle/game-core'
import { alertSentence } from '../../notify/schedule.ts'

/**
 * Stage 4 Task 7, the pure half of the away dialog: a `CatchUpSummary` turned into the rows the dialog shows, per
 * party - exp, levels gained, the most valuable drops (cards first, then by `Item.sell`), trips, deaths, and any
 * hold, flagged. Plain data and strings; the screen only lays them out (a hold in red).
 */

/** How many drops a party's row lists. */
export const AWAY_TOP_DROPS = 10

export type AwayExpRow = { characterId: CharacterId; name: string; base: number; job: number }
export type AwayLevelRow = { characterId: CharacterId; name: string; kind: 'base' | 'job'; from: number; to: number; text: string }
export type AwayDropRow = { itemId: number; name: string; amount: number; sellEach: number; card: boolean; text: string }
export type AwayHomunculusRow = { characterId: CharacterId; name: string; exp: number; levels: number; text: string }
export type AwayAlertRow = { kind: CatchUpAlertKind; atMs: number; text: string }

export type AwayPartyRow = {
  partyId: PartyId
  name: string
  exp: AwayExpRow[]
  expTotal: { base: number; job: number }
  levels: AwayLevelRow[]
  /** Homunculus exp the background rates paid in the time away, one row per owner that has a homunculus with exp. */
  homunculi: AwayHomunculusRow[]
  drops: AwayDropRow[]
  kills: number
  townTrips: number
  deaths: number
  wipes: number
  zenyEarned: number
  zenySpent: number
  alerts: AwayAlertRow[]
  /** True when an alert came up: the row is shown flagged (red). */
  flagged: boolean
  /** The row as lines of text, in the order the dialog shows them. */
  lines: string[]
}

const count = (value: number): string => value.toLocaleString('en-US')

function plural(value: number, one: string, many: string): string {
  return `${count(value)} ${value === 1 ? one : many}`
}

/** The ten most valuable drops: cards first, then the higher `Item.sell`, then the larger amount, then item id. */
export function topDrops(drops: Record<number, number>, data: GameData, limit = AWAY_TOP_DROPS): AwayDropRow[] {
  const rows: AwayDropRow[] = []
  for (const [key, amount] of Object.entries(drops)) {
    if (!(amount > 0)) continue
    const itemId = Number(key)
    const item = data.item(itemId)
    const name = item?.name ?? `Item ${itemId}`
    rows.push({ itemId, name, amount, sellEach: item?.sell ?? 0, card: item?.type === 'Card', text: `${name} ×${count(amount)}` })
  }
  rows.sort((a, b) => Number(b.card) - Number(a.card) || b.sellEach - a.sellEach || b.amount - a.amount || a.itemId - b.itemId)
  return rows.slice(0, limit)
}

/** Level-up lines of one character and track joined where they follow on (40 → 41, 41 → 43 becomes 40 → 43). */
function levelRows(lines: readonly LevelUpLine[], nameOf: (id: CharacterId) => string): AwayLevelRow[] {
  const rows: AwayLevelRow[] = []
  for (const line of lines) {
    const last = [...rows].reverse().find((row) => row.characterId === line.characterId && row.kind === line.kind)
    if (last !== undefined && last.to === line.from) {
      last.to = line.to
      continue
    }
    rows.push({ characterId: line.characterId, name: nameOf(line.characterId), kind: line.kind, from: line.from, to: line.to, text: '' })
  }
  for (const row of rows) row.text = `${row.name}: ${row.kind} level ${row.from} → ${row.to}`
  return rows
}

/** "Homunculus Lif: +1,200 exp (+2 levels)" per owner whose homunculus was paid exp; the name is the homunculus's own. */
function homunculusRows(party: PartySummary, state: GameState): AwayHomunculusRow[] {
  const rows: AwayHomunculusRow[] = []
  for (const [characterId, exp] of Object.entries(party.homunculusExp ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!(exp > 0)) continue
    const levels = party.homunculusLevels?.[characterId] ?? 0
    const own = state.characters[characterId]?.homunculus?.name
    const name = own ?? 'Homunculus'
    rows.push({ characterId, name, exp, levels, text: `${own === undefined ? 'Homunculus' : `Homunculus ${own}`}: +${count(exp)} exp${levels > 0 ? ` (+${plural(levels, 'level', 'levels')})` : ''}` })
  }
  return rows
}

function partyRow(partyId: PartyId, party: PartySummary, state: GameState, data: GameData, placeName: (map: string) => string): AwayPartyRow {
  const record = state.parties[partyId]
  const name = record?.name ?? partyId
  const nameOf = (id: CharacterId): string => state.characters[id]?.name ?? id
  const exp = Object.entries(party.exp).map(([characterId, pair]) => ({ characterId, name: nameOf(characterId), base: pair.base, job: pair.job }))
  const expTotal = exp.reduce((sum, row) => ({ base: sum.base + row.base, job: sum.job + row.job }), { base: 0, job: 0 })
  const levels = levelRows(party.levelUps, nameOf)
  const homunculi = homunculusRows(party, state)
  const drops = topDrops(party.drops, data)
  const town = record === undefined ? 'town' : placeName(record.town)
  const alerts = party.alerts.map((alert) => ({ kind: alert.kind, atMs: alert.atMs, text: alertSentence(alert.kind, name, town) }))

  const lines: string[] = [`Exp: ${count(expTotal.base)} base / ${count(expTotal.job)} job`]
  for (const row of levels) lines.push(row.text)
  for (const row of homunculi) lines.push(row.text)
  lines.push(`${plural(party.kills, 'kill', 'kills')} · ${plural(party.townTrips, 'town trip', 'town trips')} · ${plural(party.deaths, 'death', 'deaths')} · ${plural(party.wipes, 'wipe', 'wipes')}`)
  if (party.zenyEarned > 0 || party.zenySpent > 0) lines.push(`Zeny: +${count(party.zenyEarned)} / −${count(party.zenySpent)}`)
  if (drops.length > 0) lines.push(`Drops: ${drops.map((drop) => drop.text).join(', ')}`)
  for (const alert of alerts) lines.push(alert.text)

  return {
    partyId,
    name,
    exp,
    expTotal,
    levels,
    homunculi,
    drops,
    kills: party.kills,
    townTrips: party.townTrips,
    deaths: party.deaths,
    wipes: party.wipes,
    zenyEarned: party.zenyEarned,
    zenySpent: party.zenySpent,
    alerts,
    flagged: alerts.length > 0,
    lines
  }
}

/**
 * The away dialog's rows, one per party of the summary in party id order. `state` is the game after the catch-up
 * (names, towns), `placeName` the app's readable map name.
 */
export function awaySummaryRows(summary: CatchUpSummary, state: GameState, data: GameData, placeName: (map: string) => string): AwayPartyRow[] {
  return Object.keys(summary.parties)
    .sort()
    .map((partyId) => partyRow(partyId, summary.parties[partyId] as PartySummary, state, data, placeName))
}

/** "an" before a job name that starts with a vowel (an Acolyte, an Archer), else "a" (batch review L-1). */
function article(job: string): 'a' | 'an' {
  return /^[aeiou]/i.test(job) ? 'an' : 'a'
}

/**
 * "Done while you were away" (stage 5 Task 13 mockup): one line per job change or Rebirth that finished in the time
 * away, in time order. A character still in no party (it left for the wait, `jobChangeAwayDuringWait`) is said to be.
 */
export function awayJobChangeLines(summary: CatchUpSummary, state: GameState, data: GameData): string[] {
  return (summary.jobChanges ?? []).map((change) => {
    const character = state.characters[change.characterId]
    const name = character?.name ?? change.characterId
    const job = data.job(change.job)?.displayName ?? change.job
    const now = change.job === REBIRTH_JOB ? `${name} is reborn as ${article(job)} ${job}` : `${name} is now ${article(job)} ${job}`
    return character?.partyId === null ? `${now} · not in a party yet` : now
  })
}
