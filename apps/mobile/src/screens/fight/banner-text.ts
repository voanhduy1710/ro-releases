import { tuning, type Party } from '@ro-idle/game-core'
import { minutesText } from './feed-text.ts'

/** The two parts of the banner under the header: what the party is doing, and the fact that goes with it. */
export interface Banner {
  title: string
  detail: string
}

export interface BannerInput {
  party: Party
  /** `GameState.clockMs`. */
  clockMs: number
  mapName(map: string): string
  /** The largest share of HP or SP any member lacks, 0 to 1: how long a rest still takes. */
  missingShare: number
}

/** Seconds a rest still takes: the wait before regeneration starts, then a tick for each 4% still missing. */
export function restLeftMs(sinceMs: number, clockMs: number, missingShare: number): number {
  const waitLeft = Math.max(0, sinceMs + tuning.sitRegenDelayMs - clockMs)
  const ticks = Math.ceil(Math.max(0, missingShare) / (tuning.sitRegenBasisPoints / 10_000))
  return waitLeft + ticks * tuning.sitRegenTickMs
}

const whole = (ms: number): number => Math.max(0, Math.ceil(ms / 1000))

/** The banner for a party's activity, from the state alone. */
export function bannerOf({ party, clockMs, mapName, missingShare }: BannerInput): Banner {
  const activity = party.activity
  switch (activity.kind) {
    case 'idle':
      return { title: 'Idle', detail: party.targetMap === null ? 'no map chosen yet' : '' }
    case 'fighting':
      return activity.nextEncounterAtMs === null
        ? { title: 'Fighting', detail: '' }
        : { title: 'Looking for monsters', detail: `next fight in ${whole(activity.nextEncounterAtMs - clockMs)} s` }
    case 'resting':
      return { title: 'Resting', detail: `${whole(restLeftMs(activity.sinceMs, clockMs, missingShare))} s left` }
    case 'travelling': {
      const goal = activity.to === 'town' ? `town (${mapName(party.town)})` : mapName(activity.route.at(-1) ?? party.location)
      const maps = activity.route.length === 1 ? '1 map' : `${activity.route.length} maps`
      return { title: `Travelling to ${goal}`, detail: `${minutesText(activity.arriveAtMs - clockMs)} left · ${maps}` }
    }
    case 'restocking':
      return { title: 'Restocking in town', detail: `${mapName(party.location)} · ${whole(activity.doneAtMs - clockMs)} s left` }
    case 'held':
      return {
        title: 'Held in town',
        detail: activity.reason === 'restockFailed' ? 'could not buy what the restock list asks for' : 'defeated three times in a row'
      }
  }
}
