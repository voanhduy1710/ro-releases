import { advanceByRates, applyCommand, createNewGame, measureCount, tuning } from '@ro-idle/game-core'
import type { Command, GameData, GameState } from '@ro-idle/game-core'

/** Game time the bench catches up: 8 hours (stage 4 risk 1). */
export const CATCHUP_MS = 8 * 3_600_000
/** Five maps, one party of 12 on each. Each has monsters and a route from Prontera. */
export const CATCHUP_MAPS = ['prt_fild08', 'pay_dun00', 'prt_fild05', 'moc_fild07', 'gef_fild10'] as const
const MEMBERS = 12
/** Low enough that the members level up in 8 hours, so that stale rates are measured again (the costly part). */
const LEVEL = 40
const POTIONS = 20

function apply(state: GameState, data: GameData, command: Command): GameState {
  const result = applyCommand(state, data, command)
  if (result.error !== null) throw new Error(`bench-catchup setup: ${command.kind} was refused: ${result.error.message}`)
  return result.state
}

/**
 * Five parties of twelve level 40 Knights (job level 10) with a Claymore and 20 Red Potions (also their restock list, drunk below
 * 40% HP), each sent from Prontera to one of `CATCHUP_MAPS`, with 10,000,000 zeny in the purse. Made through
 * commands; the account's slots are raised to 60 directly (the game allows 30: this is a speed test).
 */
export function catchupBenchState(data: GameData): GameState {
  const claymore = data.itemByName('Claymore')
  const potion = data.itemByName('Red_Potion')
  if (claymore === undefined || potion === undefined) throw new Error('bench-catchup setup: the data has no Claymore or Red Potion')
  let state = createNewGame(1)
  state = { ...state, account: { ...state.account, slots: CATCHUP_MAPS.length * MEMBERS } }
  state = apply(state, data, { kind: 'setDebug', on: true })
  state = apply(state, data, { kind: 'debugGiveZeny', amount: 10_000_000 })
  const raises: [('str' | 'agi' | 'vit' | 'dex'), number][] = [['str', 40], ['agi', 20], ['vit', 20], ['dex', 15]]
  for (let party = 0; party < CATCHUP_MAPS.length; party++) {
    const leader = `p${party * MEMBERS + 1}`
    for (let member = 0; member < MEMBERS; member++) {
      const n = party * MEMBERS + member + 1
      const id = `c${n}`
      state = apply(state, data, { kind: 'createCharacter', name: `Bench${n}`, gender: 'Male', hair: { style: 1, color: 1 } })
      state = apply(state, data, { kind: 'debugSetLevel', characterId: id, baseLevel: LEVEL, jobLevel: 10, job: 'Knight' })
      for (const [stat, value] of raises) for (let at = 1; at < value; at++) state = apply(state, data, { kind: 'raiseStat', characterId: id, stat })
      state = apply(state, data, { kind: 'debugGiveItem', itemId: claymore.id })
      const pieceId = Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === claymore.id).at(-1)?.id
      if (pieceId === undefined) throw new Error('bench-catchup setup: the Claymore was not stored')
      state = apply(state, data, { kind: 'equip', characterId: id, pieceId })
      state = apply(state, data, { kind: 'debugGiveItem', itemId: potion.id, amount: POTIONS })
      state = apply(state, data, { kind: 'carryItem', characterId: id, itemId: potion.id, amount: POTIONS })
      state = apply(state, data, { kind: 'setRestock', characterId: id, rules: [{ itemId: potion.id, amount: POTIONS }] })
      state = apply(state, data, {
        kind: 'setSkillRules',
        characterId: id,
        rules: [{ id: 'p', when: { kind: 'selfHpBelow', percent: 40 }, then: { kind: 'item', itemId: potion.id } }]
      })
      if (member > 0) {
        state = apply(state, data, { kind: 'assignToParty', characterId: id, partyId: leader })
      }
    }
    state = apply(state, data, { kind: 'setPartyMap', partyId: leader, map: CATCHUP_MAPS[party] as string })
  }
  return state
}

/**
 * The most measurements one bench party may take over 30 days of catch-up (stage 4 Task 7 and Review Focus 1; the
 * plan's number was 10). Owner's call 2026-11-30 (the middle setting of
 * docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md): stale rates are measured again in windows that double
 * (`tuning.rateReuseGrowth` 1), which gives 1, 12, 2, 1, 9 measurements over 30 days of the bench state (9, 12, 2, 1, 9 in Review
 * Focus 1, where one member starts at level 99). The cap is
 * that worst case, 12, plus a quarter for small tuning or data changes; a jump past it means the reuse window or the
 * level-up staleness changed and the catch-up time must be looked at again.
 */
export const MAX_MEASURES_30_DAYS = 15

/**
 * The same cap for a party paid in stretches (item 307, `PartyRates.stretch`: no sit rule, no refill in its first ten
 * minutes on the map), as four of the five bench parties are. Each of its measurements is a sample of 2 to 5 minutes, not of whole
 * cycles of up to an hour, so it takes more of them for the same time: 15, 56, 16 and 13 over 30 days of the bench state
 * advanced one party after another. The worst, plus a quarter. The time budgets of these tests did not change.
 */
export const MAX_STRETCHES_30_DAYS = 70

/** The cap of measurements over 30 days for a bench party: only the one on gef_fild10 empties its bags soon enough to be sampled over whole cycles. */
export function maxMeasures30Days(state: GameState, partyId: string): number {
  return state.parties[partyId]?.targetMap === 'gef_fild10' ? MAX_MEASURES_30_DAYS : MAX_STRETCHES_30_DAYS
}

/**
 * The 8 h PC budget of this bench: 1,200 ms, owner 2026-11-30, after the middle reuse setting (`tuning.rateReuseGrowth`
 * 1 re-measures stale rates after level-ups, measured 1026-1060 ms on a loaded PC, 876-911 ms alone). Raised from
 * `tuning.catchupPcBudgetMs` (1,000 ms), which still sets the other catch-up bounds (30 days, predictAlerts).
 */
export const CATCHUP_8H_BUDGET_MS = 1200

export type CatchupBench = { ms: number; budgetMs: number; measures: number; parties: number; state: GameState }

/**
 * Stage 4 Task 6 (risk 1): 8 hours of the five parties through `advanceByRates`, one party after another as the
 * offline catch-up will do. `nowMs` is the caller's clock; only the catching up is timed, not the building.
 */
export function benchCatchup(data: GameData, nowMs: () => number, start: GameState = catchupBenchState(data)): CatchupBench {
  const ids = Object.keys(start.parties).sort()
  let state = start
  const startedAt = nowMs()
  for (const id of ids) state = advanceByRates(state, data, id, CATCHUP_MS).state
  const ms = nowMs() - startedAt
  const measures = ids.reduce((sum, id) => sum + measureCount(state, id), 0)
  return { ms, budgetMs: CATCHUP_8H_BUDGET_MS, measures, parties: ids.length, state }
}

export function formatCatchup(bench: CatchupBench): string {
  const verdict = bench.ms <= bench.budgetMs ? 'within' : 'OVER'
  return `bench-catchup: 8 h for ${bench.parties} parties of 12 through advanceByRates took ${bench.ms.toFixed(0)} ms (${verdict} the PC budget of ${bench.budgetMs} ms); ${bench.measures} measurements.`
}
