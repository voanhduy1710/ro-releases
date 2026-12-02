import type { GameData } from './data/game-data.ts'
import type { GameState } from './state/types.ts'
import { catchUp, type CatchUpSummary } from './background/catch-up.ts'
import { settlePartyRewards, emptyTally } from './background/apply.ts'
import { invalidateRates } from './background/rates.ts'
import { openDraft, putParty } from './engine/draft.ts'
import { invalid } from './engine/command-kit.ts'
import type { CommandResult } from './engine/command-types.ts'
import { tuning } from './tuning.ts'

export type TimeBank = { balanceMs: number; earnCarry: number }
export type BankTuning = { enabled: boolean; capMs: number; playedCreditPercent: number; rewardPercent: number }
/** Both earning sources are opt-in. Disabled returns the exact input, without adding save fields. */
export function creditTimeBank(state: GameState, elapsedMs: number, source: 'played' | 'overflow', config: BankTuning = tuning.offlineBank): GameState {
  if (!config.enabled || !Number.isSafeInteger(elapsedMs) || elapsedMs <= 0) return state
  const bank = state.account.timeBank ?? { balanceMs: 0, earnCarry: 0 }
  const numerator = Math.min(Number.MAX_SAFE_INTEGER, elapsedMs * (source === 'played' ? config.playedCreditPercent : 100) + bank.earnCarry)
  const balanceMs = Math.min(config.capMs, bank.balanceMs + Math.trunc(numerator / 100))
  const earnCarry = balanceMs >= config.capMs ? 0 : numerator % 100
  return { ...state, account: { ...state.account, timeBank: { balanceMs, earnCarry } } }
}
/** Settle rewards under their original rate before changing the temporary payout context. */
function settled(state: GameState, data: GameData, summary?: CatchUpSummary): GameState {
  const draft = openDraft(state)
  for (const party of Object.values(state.parties)) {
    const tally = summary ? emptyTally(state.clockMs) : undefined
    putParty(draft, settlePartyRewards(draft, data, party, tally))
    const row = summary?.parties[party.id]
    if (row && tally) {
      for (const [id, n] of Object.entries(tally.drops)) row.drops[Number(id)] = (row.drops[Number(id)] ?? 0) + n
      row.pieces.push(...tally.pieces)
      row.zenyEarned += tally.autoSoldZeny + Math.max(0, tally.zeny)
      row.zenySpent += Math.max(0, -tally.zeny)
    }
  }
  let next = draft.state
  for (const id of Object.keys(next.parties)) next = invalidateRates(next, id)
  return next
}
export function spendTimeBank(state: GameState, data: GameData, ms: number, config: BankTuning = tuning.offlineBank): CommandResult {
  if (!config.enabled) return invalid(state, 'timeBank', 'Time bank is off pending owner approval.')
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > Math.min(config.capMs, state.account.timeBank?.balanceMs ?? 0)) return invalid(state, 'ms', 'Choose a positive time within the bank balance.')
  let next = settled(state, data)
  next = { ...next, account: { ...next.account, timeBank: { ...next.account.timeBank!, balanceMs: next.account.timeBank!.balanceMs - ms } }, settings: { ...state.settings, expRate: Math.trunc(state.settings.expRate * config.rewardPercent / 100), bankZenyPercent: config.rewardPercent } }
  const done = catchUp(next, data, ms)
  next = settled(done.state, data, done.summary)
  return { state: { ...next, settings: state.settings }, error: null, summary: done.summary }
}
export function timeBankFieldsProblem(raw: unknown): string | null {
  const s = raw as GameState | null
  const b = s?.account?.timeBank
  if (b !== undefined && (typeof b !== 'object' || b === null || !Number.isSafeInteger(b.balanceMs) || b.balanceMs < 0 || !Number.isSafeInteger(b.earnCarry) || b.earnCarry < 0 || b.earnCarry >= 100)) return 'account.timeBank: invalid balance or carry'
  const p = s?.settings?.bankZenyPercent
  return p !== undefined && (!Number.isSafeInteger(p) || p < 0 || p > 100) ? 'settings.bankZenyPercent: invalid reward percent' : null
}
