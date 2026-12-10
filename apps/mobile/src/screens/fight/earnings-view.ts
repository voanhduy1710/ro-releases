import type { GameData, GameState, Party } from '@ro-idle/game-core'
import { waitText } from '../character/job-change-view.ts'
import type { LiveRates } from '../../store/live-earnings.ts'
import { partyExpPerHour } from '../party/party-rows.ts'

/**
 * Phase 2 Task 2.3: what the party earns per hour, from its measured background rates. No power number: only exp,
 * kills and the time to the leader's next base level.
 */
export interface Earnings {
  baseExpPerHour: number
  jobExpPerHour: number
  killsPerHour: number
  /** Game time until the leader (first member) reaches its next base level at its own rate; null when it earns none. */
  levelInMs: number | null
}

/** The job exp per hour of every member together (the job half of `partyExpPerHour`); null: not measured. */
export function partyJobExpPerHour(party: Party): number | null {
  const rates = party.background?.rates
  if (rates === null || rates === undefined) return null
  let total = 0
  for (const pair of Object.values(rates.expPerHour)) total += pair.job
  return Math.round(total)
}

/**
 * The party's earnings per hour; null while its rates are not measured. `live` (phase 2 fix 1): what the watched
 * party's own events measured (the engine forgets a watched party's background rates); it is preferred when given.
 */
export function earningsOf(party: Party, state: GameState, data: GameData, live: LiveRates | null = null): Earnings | null {
  if (live !== null) {
    const leaderId = party.members[0]
    return {
      baseExpPerHour: live.baseExpPerHour,
      jobExpPerHour: live.jobExpPerHour,
      killsPerHour: live.killsPerHour,
      levelInMs: levelInMs(party, state, data, leaderId === undefined ? undefined : (live.baseByCharacter[leaderId] ?? 0))
    }
  }
  const rates = party.background?.rates
  if (rates === null || rates === undefined) return null
  let kills = 0
  for (const count of Object.values(rates.killsPerHour)) kills += count
  return {
    baseExpPerHour: partyExpPerHour(party) ?? 0,
    jobExpPerHour: partyJobExpPerHour(party) ?? 0,
    killsPerHour: Math.round(kills),
    levelInMs: levelInMs(party, state, data, party.members[0] === undefined ? undefined : rates.expPerHour[party.members[0]]?.base)
  }
}

/** Game time until the leader's next base level at `rate` base exp per hour. */
function levelInMs(party: Party, state: GameState, data: GameData, rate: number | undefined): number | null {
  const leaderId = party.members[0]
  const leader = leaderId === undefined ? undefined : state.characters[leaderId]
  if (leader === undefined || rate === undefined || rate <= 0) return null
  const needed = data.expTable(leader.job, 'base')?.exp[leader.baseLevel - 1] ?? 0
  if (needed <= 0) return null
  return Math.ceil((Math.max(0, needed - leader.baseExp) / rate) * 3_600_000)
}

/** "Base 1,240/h · Job 610/h · 85 kills/h · level in 31 min"; "Measuring…" for none. */
export function earningsText(earnings: Earnings | null): string {
  if (earnings === null) return 'Measuring…'
  const number = (value: number) => value.toLocaleString('en-US')
  const parts = [
    `Base ${number(earnings.baseExpPerHour)}/h`,
    `Job ${number(earnings.jobExpPerHour)}/h`,
    `${number(earnings.killsPerHour)} ${earnings.killsPerHour === 1 ? 'kill' : 'kills'}/h`
  ]
  if (earnings.levelInMs !== null) parts.push(`level in ${waitText(earnings.levelInMs)}`)
  return parts.join(' · ')
}
