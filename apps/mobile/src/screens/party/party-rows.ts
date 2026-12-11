import { isRateFighting, placeOf, tuning, type Character, type GameData, type GameState, type Party, type PartyId } from '@ro-idle/game-core'
import { bannerOf } from '../fight/banner-text.ts'

/**
 * Stage 4 Task 9, the pure half of the Party tab: each party as one row of the list, and the facts of the detail
 * page. Plain data and strings; the screens only lay them out. No rules: everything is read off the state.
 */

export type PartyHold = 'wipes' | 'restockFailed' | null

export interface PartyRow {
  partyId: PartyId
  name: string
  members: number
  /** The map it farms, readable name + code; null when none is chosen. */
  map: string | null
  /** Where it is now, readable name + code. */
  place: string
  /** What it is doing, in the Fight banner's words. */
  activity: string
  held: PartyHold
  /** Base exp per hour of the whole party, from its measured background rates; null while none are measured. */
  expPerHour: number | null
}

/** Why a party waits in town, or null when it does not. */
export function holdOf(party: Party): PartyHold {
  return party.activity.kind === 'held' ? party.activity.reason : null
}

/** The base exp per hour of every member together, from the party's measured rates (null: not measured). */
export function partyExpPerHour(party: Party): number | null {
  const rates = party.background?.rates
  if (rates === null || rates === undefined) return null
  let total = 0
  for (const pair of Object.values(rates.expPerHour)) total += pair.base
  return Math.round(total)
}

/** One row per party, in party id order (`p1`, `p2`, … `p10` by number). */
export function partyRows(state: GameState, mapName: (map: string) => string): PartyRow[] {
  return partyIds(state).map((id) => {
    const party = state.parties[id] as Party
    return {
      partyId: id,
      name: party.name,
      members: party.members.length,
      map: party.targetMap === null ? null : mapName(party.targetMap),
      place: mapName(placeOf(party, state.clockMs)),
      activity: bannerOf({ party, clockMs: state.clockMs, mapName, missingShare: 0 }).title,
      held: holdOf(party),
      expPerHour: partyExpPerHour(party)
    }
  })
}

/** Party ids by their number (`p2` before `p10`). */
export function partyIds(state: GameState): PartyId[] {
  return Object.keys(state.parties).filter((id) => state.parties[id]!.members.length > 0).sort((a, b) => idNumber(a) - idNumber(b) || a.localeCompare(b))
}

/** Character ids by their number (`c2` before `c10`). */
export function characterIds(state: GameState): string[] {
  return Object.keys(state.characters).sort((a, b) => idNumber(a) - idNumber(b) || a.localeCompare(b))
}

function idNumber(id: string): number {
  const n = Number(id.slice(1))
  return Number.isFinite(n) ? n : 0
}

/** The words for a hold, for the red line of a held party. */
export function holdText(held: Exclude<PartyHold, null>): string {
  return held === 'wipes' ? 'Held: defeated three times in a row' : 'Held: could not buy what a restock list asks for'
}

/** "1,234 base exp / h", or a dash while nothing is measured. */
export function expRateText(expPerHour: number | null): string {
  return expPerHour === null ? 'exp / h not measured yet' : `${expPerHour.toLocaleString('en-US')} base exp / h`
}

/** `Swordman Lv 28 / 14`. */
export function characterLine(character: Character, data: GameData): string {
  const job = data.job(character.job)?.displayName ?? character.job.replaceAll('_', ' ')
  return `${job} Lv ${character.baseLevel} / ${character.jobLevel}`
}

/** One character the member picker offers: those not in this party, with where they are now. */
export interface PickRow {
  characterId: string
  name: string
  line: string
  /** The party it is in now (its name), or null. */
  from: string | null
  /** Why it cannot join (a job change under way), or null. */
  blocked: string | null
}

/** The characters the member picker lists for `partyId`: everyone not already in it, by id. */
export function pickRows(state: GameState, data: GameData, partyId: PartyId): PickRow[] {
  const rows: PickRow[] = []
  for (const id of characterIds(state)) {
    const character = state.characters[id] as Character
    if (character.partyId === partyId) continue
    const from = character.partyId === null ? null : (state.parties[character.partyId]?.name ?? null)
    const changing = character.jobChange ?? null
    rows.push({
      characterId: id,
      name: character.name,
      line: characterLine(character, data),
      from,
      blocked: changing === null ? null : `Changing job to ${changing.toJob.replaceAll('_', ' ')}`
    })
  }
  return rows
}

/** Whether the party has room for one more member. */
export function partyHasRoom(party: Party): boolean {
  return party.members.length < tuning.maxPartyMembers
}

/** Parties whose fight a member leaving (or a disband) would lose: `sure` (a watched fight is on) and `maybe` (fights by rates). */
export interface FightRisk {
  sure: string[]
  maybe: string[]
}

/** Whether a party is surely in a fight (a live encounter), maybe (it fights by rates, out of sight), or not. */
export function fightRiskOf(party: Party | undefined): 'sure' | 'maybe' | null {
  if (party === undefined) return null
  if (party.encounter !== null) return 'sure'
  return isRateFighting(party) ? 'maybe' : null
}

/** The risk for the given parties (null ids are skipped); names, each once, in order. */
export function partiesFightRisk(state: GameState, partyIds: readonly (PartyId | null)[]): FightRisk {
  const risk: FightRisk = { sure: [], maybe: [] }
  for (const id of partyIds) {
    if (id === null) continue
    const party = state.parties[id]
    const kind = fightRiskOf(party)
    if (party === undefined || kind === null || risk.sure.includes(party.name) || risk.maybe.includes(party.name)) continue
    risk[kind].push(party.name)
  }
  return risk
}

/**
 * The fight lost if `characterId` moves to `targetPartyId` (null: to no party): that of the party it leaves. The
 * target loses nothing (a newcomer fights from the next fight). Empty when it stays in the same party.
 */
export function fightsLostBy(state: GameState, characterId: string, targetPartyId: PartyId | null): FightRisk {
  const from = state.characters[characterId]?.partyId ?? null
  if (from === targetPartyId) return { sure: [], maybe: [] }
  return partiesFightRisk(state, [from])
}

/** The party's name for a message; "Party" when it has none, never a raw id. */
export function partyLabel(party: Party | undefined): string {
  return party !== undefined && party.name.trim() !== '' ? party.name : 'Party'
}

/**
 * The fight lost if `party` is sent to `map` (null: home) by `setPartyMap` or `huntBoss`: its own, when it is in one and
 * the order changes where it goes. Nothing is lost when it already farms (or travels to) that map.
 */
export function sendLosesFight(party: Party | undefined, map: string | null): FightRisk {
  const risk: FightRisk = { sure: [], maybe: [] }
  if (party === undefined || party.targetMap === map) return risk
  const kind = fightRiskOf(party)
  if (kind !== null) risk[kind].push(party.name)
  return risk
}

/** The fight lost if `party` calls off its boss hunt: it goes back to its old map, so nothing is lost when it is there. */
export function cancelHuntLosesFight(party: Party | undefined): FightRisk {
  const order = party?.bossOrder ?? null
  if (party === undefined || order === null) return { sure: [], maybe: [] }
  return sendLosesFight(party, order.thenMap)
}

/** The warning for a change (`what`: "Moving Ann", "Deleting Ann", ...); '' when no fight is at risk. */
export function lossText(what: string, risk: FightRisk): string {
  const { sure, maybe } = risk
  if (sure.length === 0 && maybe.length === 0) return ''
  const tail = 'the members still standing die, pay the death penalty and go back to town.'
  const sureText = `${what} loses the running fight of ${sure.join(' and ')}: ${tail}`
  const verb = maybe.length === 1 ? 'is' : 'are'
  const fights = maybe.length === 1 ? 'it fights' : 'they fight'
  const maybeIn = `If ${maybe.join(' and ')} ${verb} in a fight right now (${fights} out of sight)`
  if (maybe.length === 0) return sureText
  if (sure.length === 0) return `${maybeIn}, ${what.charAt(0).toLowerCase()}${what.slice(1)} loses it: ${tail}`
  return `${sureText} ${maybeIn}, that fight is lost too.`
}
