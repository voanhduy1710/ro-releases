import type { CatchUpAlertKind, CatchUpSummary, CharacterId, Command, GameData, GameState, LevelUpLine, PartyId, PartySummary } from '@ro-idle/game-core'
import { REBIRTH_JOB } from '@ro-idle/game-core'
import { alertSentence } from '../../notify/schedule.ts'
import { awayText, durationText } from '../../store/away.ts'
import type { AwayReport } from '../../store/game-store.ts'
import { characterPath } from '../fight/character-route.ts'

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

/**
 * The ten most valuable drops: cards first, then the higher `Item.sell`, then the larger amount, then item id. Items
 * that share one name (the slot variants of "Club") are one row, so the list never reads "Club ×7, Club ×3"; the row
 * keeps the id of the variant there is most of.
 */
export function topDrops(drops: Record<number, number>, data: GameData, limit = AWAY_TOP_DROPS): AwayDropRow[] {
  const byName = new Map<string, AwayDropRow & { most: number }>()
  for (const [key, amount] of Object.entries(drops)) {
    if (!(amount > 0)) continue
    const itemId = Number(key)
    const item = data.item(itemId)
    const name = item?.name ?? `Item ${itemId}`
    const seen = byName.get(name)
    if (seen === undefined) {
      byName.set(name, { itemId, name, amount, most: amount, sellEach: item?.sell ?? 0, card: item?.type === 'Card', text: '' })
      continue
    }
    seen.amount += amount
    if (amount > seen.most || (amount === seen.most && itemId < seen.itemId)) {
      seen.most = amount
      seen.itemId = itemId
      seen.sellEach = item?.sell ?? 0
      seen.card = item?.type === 'Card'
    }
  }
  const rows: AwayDropRow[] = [...byName.values()].map(({ most: _most, ...row }) => ({ ...row, text: `${row.name} ×${count(row.amount)}` }))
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

/** One "Needs you" line of the Welcome back sheet (Task 6.2) and its one action: a command to send or a route to open (with no `at` nonce; the sheet adds one at the tap). */
export type NeedRow = {
  kind: 'held' | 'restockFailed' | 'jobDone' | 'points'
  text: string
  tone: 'bad' | 'warn'
  action: { label: string; route?: string; command?: Command }
}

/**
 * What needs the player after time away, most urgent first: parties held now (Resume), parties waiting for a restock
 * they could not buy (their leader's Rules), job changes finished while away, then characters with points to spend.
 * Read from the game as it is now, so a hold already lifted is not listed.
 */
export function needsYou(summary: CatchUpSummary, state: GameState, data: GameData): NeedRow[] {
  const held: NeedRow[] = []
  const restock: NeedRow[] = []
  for (const partyId of Object.keys(state.parties).sort()) {
    const party = state.parties[partyId]
    if (party === undefined || party.activity.kind !== 'held') continue
    if (party.activity.reason === 'wipes') {
      held.push({ kind: 'held', tone: 'bad', text: `${party.name} is held after ${plural(party.wipeStreak, 'wipe', 'wipes')}`, action: { label: 'Resume', command: { kind: 'resumeParty', partyId } } })
    } else {
      const leader = party.members[0]
      restock.push({
        kind: 'restockFailed',
        tone: 'bad',
        text: `${party.name} could not buy its restock items`,
        action: leader === undefined ? { label: 'Resume', command: { kind: 'resumeParty', partyId } } : { label: 'Restock', route: characterPath('rules', leader) }
      })
    }
  }
  const jobLines = awayJobChangeLines(summary, state, data)
  const jobs: NeedRow[] = (summary.jobChanges ?? []).map((change, index) => ({
    kind: 'jobDone',
    tone: 'warn',
    text: jobLines[index] ?? '',
    action: { label: 'View', route: characterPath('status', change.characterId) }
  }))
  // Points nag only after levelling while away; a balance left from before is the player's own choice.
  const levelled = new Set<CharacterId>()
  for (const party of Object.values(summary.parties)) for (const line of party?.levelUps ?? []) levelled.add(line.characterId)
  const points: NeedRow[] = []
  for (const characterId of [...levelled].sort()) {
    const character = state.characters[characterId]
    if (character === undefined) continue
    const parts: string[] = []
    if (character.statPoints > 0) parts.push(`${count(character.statPoints)} status`)
    if (character.skillPoints > 0) parts.push(`${count(character.skillPoints)} skill`)
    if (parts.length === 0) continue
    const one = parts.length === 1 && (character.statPoints === 1 || (character.statPoints === 0 && character.skillPoints === 1))
    points.push({
      kind: 'points',
      tone: 'warn',
      text: `${character.name} has ${parts.join(' and ')} ${one ? 'point' : 'points'} to spend`,
      action: { label: 'Spend', route: characterPath(character.statPoints > 0 ? 'status' : 'skills', characterId) }
    })
  }
  return [...held, ...restock, ...jobs, ...points]
}

/**
 * The sheet's top line: while the time away is being worked out, what is left ("Working out 59 min…"). Then the
 * notice's own sentence (`awayText`, as it is), except with no party and all the time covered: there is no party to
 * have carried on, so the line is just how long (bug 9). "All covered" is the notice's own test, `coveredMs >= awayMs`
 * floored.
 */
export function welcomeLine(away: AwayReport, state: GameState): string {
  if (!away.done) return `Working out ${durationText(Math.max(0, away.awayMs - away.coveredMs))}…`
  const anyParty = Object.values(state.parties).some((party) => party !== undefined && party.members.length > 0)
  const allCovered = away.coveredMs >= Math.floor(away.awayMs)
  return !anyParty && allCovered ? `You were away for ${durationText(away.awayMs)}.` : awayText(away)
}
