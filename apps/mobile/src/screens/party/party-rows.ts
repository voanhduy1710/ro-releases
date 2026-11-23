import { placeOf, tuning, type Character, type GameData, type GameState, type Party, type PartyId } from '@ro-idle/game-core'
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
  return Object.keys(state.parties).sort((a, b) => idNumber(a) - idNumber(b) || a.localeCompare(b))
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

/**
 * The parties whose running fight ends with no reward if `characterId` moves to `targetPartyId` (null: to no party):
 * its own party and the target, when a fight is on in them. Names, in that order, each once.
 */
export function fightsEndedBy(state: GameState, characterId: string, targetPartyId: PartyId | null): string[] {
  const from = state.characters[characterId]?.partyId ?? null
  if (from === targetPartyId) return []
  const names: string[] = []
  for (const id of [from, targetPartyId]) {
    if (id === null) continue
    const party = state.parties[id]
    if (party === undefined || party.encounter === null || names.includes(party.name)) continue
    names.push(party.name)
  }
  return names
}
