import { isTown, type GameData, type Party } from '@ro-idle/game-core'
import { partyLabel } from '../party/party-rows.ts'

/**
 * Phase 2 Task 2.5: the words of the Fight home's top lines (party chips, place line, held strip). Pure; read off
 * the party alone.
 */

export interface StateTag {
  text: 'Fighting' | 'Resting' | 'Travelling' | 'Held' | 'In town' | 'Idle'
  tone: 'good' | 'info' | 'warn' | 'bad'
}

/** What a party's chip says it is doing: Fighting, Resting, Travelling, Held (red) or In town; Idle in a field. */
export function partyStateTag(party: Party, data: GameData): StateTag {
  switch (party.activity.kind) {
    case 'fighting':
      // Looking for the next monster counts as fighting too: the party is out on its map.
      return { text: 'Fighting', tone: 'good' }
    case 'resting':
      return { text: 'Resting', tone: 'info' }
    case 'travelling':
      return { text: 'Travelling', tone: 'info' }
    case 'held':
      return { text: 'Held', tone: 'bad' }
    case 'restocking':
      return { text: 'In town', tone: 'info' }
    case 'idle':
      return isTown(data, party.location) || party.location === party.town ? { text: 'In town', tone: 'info' } : { text: 'Idle', tone: 'warn' }
  }
}

const membersText = (count: number): string => (count === 1 ? '1 member' : `${count} members`)

/** Whole minutes still to go, never under 1 while the trip is on. */
const minutesLeft = (ms: number): string => `${Math.max(1, Math.ceil(ms / 60_000))} min`

/**
 * The one place line under the chips: "Payon Field 03 · 3 members", or for a party on the way
 * "→ Payon Field 03 · 3 min · 3 members". `placeName` turns a map code into the player's place name.
 */
export function placeLine(party: Party, clockMs: number, placeName: (map: string) => string): string {
  const activity = party.activity
  const members = membersText(party.members.length)
  if (activity.kind === 'travelling') {
    const goal = activity.to === 'town' ? party.town : (activity.route.at(-1) ?? party.location)
    return `→ ${placeName(goal)} · ${minutesLeft(activity.arriveAtMs - clockMs)} · ${members}`
  }
  return `${placeName(party.location)} · ${members}`
}

/**
 * A held party's strip: why it waits in a short line ("Held: 3 wipes in a row"), and where on the second
 * ("Waiting in Prontera"), so the reason is never cut at 360 px. Null for a party that is not held.
 */
export function heldText(party: Party, placeName: (map: string) => string): { text: string; detail: string } | null {
  if (party.activity.kind !== 'held') return null
  const why = party.activity.reason === 'wipes' ? (party.wipeStreak === 1 ? '1 wipe' : `${party.wipeStreak} wipes in a row`) : 'restock items missing'
  return { text: `Held: ${why}`, detail: `Waiting in ${placeName(party.location)}` }
}

/** The toast after Resume, from where the party is going now: out to its map, or staying in its town. */
export function resumeText(party: Party, placeName: (map: string) => string): string {
  if (party.targetMap !== null) return `${partyLabel(party)} sets out for ${placeName(party.targetMap)}.`
  return `${partyLabel(party)} is back in ${placeName(party.town)}.`
}
