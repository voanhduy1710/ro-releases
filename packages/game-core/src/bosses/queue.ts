import type { GameData } from '../data/game-data.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { invalid } from '../engine/command-kit.ts'
import type { PartyRun, Run } from '../engine/party-run.ts'
import type { GameState, Party } from '../state/types.ts'
import { setPartyMap } from '../engine/command-party.ts'
import { huntBoss } from './hunt.ts'
import { bossIsUp, bossTimer } from './timers.ts'
import { searchMs } from '../world/crowding.ts'
import { bossListProblem, type BossQueue, type BossList } from './queue-types.ts'

function put(state: GameState, party: Party): GameState {
  return { ...state, parties: { ...state.parties, [party.id]: party } }
}
/** Bounded scan: try available entries first; if all are blocked, stay here until the earliest existing respawn. */
export function selectQueuedBoss(state: GameState, data: GameData, party: Party, queue: BossQueue): GameState {
  let next = put(state, { ...party, bossQueue: queue, bossOrder: null })
  let q = { ...queue }
  delete q.waitUntilMs
  let waiting: { index: number; remaining: number; atMs: number } | undefined
  for (let attempts = 0; attempts < q.entries.length; attempts++) {
    if (q.index >= q.entries.length) {
      if (!q.loop) break
      q.index = 0
      q.remaining = q.entries[0]?.repeats ?? 0
    }
    const entry = q.entries[q.index]
    if (!entry) break
    const timer = bossTimer(next, data, entry.key)
    if (timer?.respawnAtMs != null && timer.respawnAtMs > state.clockMs && (!waiting || timer.respawnAtMs < waiting.atMs)) {
      waiting = { index: q.index, remaining: q.remaining, atMs: timer.respawnAtMs }
    }
    const tried = timer && bossIsUp(timer, state.clockMs)
      ? huntBoss(next, data, { kind: 'huntBoss', partyId: party.id, key: entry.key, auto: false }) : null
    if (tried && tried.error === null) {
      delete q.note
      const sent = tried.state.parties[party.id]!
      return put(tried.state, { ...sent, bossQueue: q, bossOrder: sent.bossOrder ? { ...sent.bossOrder, thenMap: q.returnMap } : null })
    }
    q.note = `${entry.key}: ${tried?.error?.message ?? 'cooldown or unavailable'}; skipped.`
    q.index++
    q.remaining = q.entries[q.index]?.repeats ?? 0
  }
  if (waiting) {
    q = { ...q, index: waiting.index, remaining: waiting.remaining, waitUntilMs: waiting.atMs, note: 'Waiting here for the next boss to respawn.' }
    const here = next.parties[party.id]!
    // Finish an existing encounter, trip, rest or restock first (the next encounter boundary parks the party via
    // advanceBossQueue). Otherwise wait in place, without an extra trip, fee or RNG roll.
    const idle = here.encounter === null && here.activity.kind === 'fighting'
    return put(next, { ...here, bossQueue: q, ...(idle ? { activity: { kind: 'fighting', nextEncounterAtMs: waiting.atMs } as const } : {}) })
  }
  q.active = false
  next = put(next, { ...next.parties[party.id]!, bossQueue: q, bossOrder: null })
  const back = setPartyMap(next, data, { kind: 'setPartyMap', partyId: party.id, map: q.returnMap })
  return back.error === null ? back.state : put(next, { ...next.parties[party.id]!, bossQueue: { ...q, note: back.error.message } })
}
export function queueCommand(state: GameState, data: GameData, command: Extract<Command, { kind: 'setBossQueue' | 'saveBossList' | 'deleteBossList' }>): CommandResult {
  if (command.kind === 'deleteBossList') return { state: { ...state, account: { ...state.account, bossLists: (state.account.bossLists ?? []).filter(l => l.name !== command.name) } }, error: null }
  const list: BossList = command.list
  const problem = bossListProblem(list)
  if (problem) return invalid(state, 'list', problem)
  const copy = { name: list.name.trim(), entries: list.entries.map(e => ({ ...e })), loop: list.loop }
  if (command.kind === 'saveBossList') {
    const lists = (state.account.bossLists ?? []).filter(l => l.name !== copy.name)
    if (lists.length >= 100) return invalid(state, 'list', 'Remove a saved list first (100 maximum).')
    return { state: { ...state, account: { ...state.account, bossLists: [...lists, copy] } }, error: null }
  }
  const party = state.parties[command.partyId]
  if (!party || !party.members.length) return invalid(state, 'partyId', 'Choose a populated party.')
  const q: BossQueue = { ...copy, index: 0, remaining: copy.entries[0]?.repeats ?? 0, active: copy.entries.length > 0, returnMap: party.bossQueue?.active ? party.bossQueue.returnMap : party.bossOrder?.thenMap ?? party.targetMap }
  return { state: selectQueuedBoss(state, data, party, q), error: null }
}
/** Called only between encounters. Uses the actual event time, never the call's start time. */
export function advanceBossQueue(run: Run, pr: PartyRun, atMs: number, defeated: boolean): boolean {
  const q = pr.party.bossQueue
  if (!q?.active) return false
  const updated = { ...q }
  if (!defeated && q.waitUntilMs !== undefined && atMs < q.waitUntilMs) {
    pr.party = { ...pr.party, activity: { kind: 'fighting', nextEncounterAtMs: q.waitUntilMs } }
    return true
  }
  if (defeated) {
    updated.remaining--
    if (updated.remaining <= 0) { updated.index++; updated.remaining = updated.entries[updated.index]?.repeats ?? 0 }
  } else if (q.waitUntilMs === undefined) {
    const entry = updated.entries[updated.index]
    const timer = entry ? bossTimer(run.draft.state, run.data, entry.key) : undefined
    if (timer && bossIsUp(timer, atMs)) return false
    updated.index++
    updated.remaining = updated.entries[updated.index]?.repeats ?? 0
  }
  const clockMs = run.draft.state.clockMs
  const before = run.draft.state.account.zeny
  const state = selectQueuedBoss(put({ ...run.draft.state, clockMs: atMs }, pr.party), run.data, pr.party, updated)
  const next = { ...state.parties[pr.party.id]!, wipeStreak: pr.party.wipeStreak, wipeFreeFightMs: pr.party.wipeFreeFightMs ?? 0 }
  run.draft.state = { ...put(state, next), clockMs }
  const from = pr.party.location
  pr.party = next
  // Reported as any trip is, so its Kafra fee reaches the away summary once (background/apply.ts `flush`).
  if (next.activity.kind === 'travelling') pr.events?.push({ kind: 'travelStarted', atMs, partyId: next.id, from, route: next.activity.route, to: next.activity.to, arriveAtMs: next.activity.arriveAtMs, reason: 'toMap', zeny: before - state.account.zeny })
  return true
}
/** Explicit map/hunt actions replace queue automation. */
export function stopQueue(result: CommandResult, partyId: string): CommandResult {
  const party = result.state.parties[partyId]
  if (result.error || !party?.bossQueue?.active) return result
  return { ...result, state: put(result.state, { ...party, bossQueue: { ...party.bossQueue, active: false } }) }
}
/**
 * A party parked for a queue's respawn wait sleeps until that time. When a command ends or replaces the wait (Stop,
 * a new list, a map, hunt or roam order that leaves the party where it is), it looks for its next fight from now,
 * as after any fight, instead of idling until the old respawn time.
 */
export function wakeStoppedWaits(before: GameState, after: GameState, data: GameData): GameState {
  let next = after
  for (const old of Object.values(before.parties)) {
    const waitMs = old.bossQueue?.active ? old.bossQueue.waitUntilMs : undefined
    if (waitMs === undefined) continue
    const party = next.parties[old.id]
    if (!party || party.encounter !== null || (party.bossQueue?.active && party.bossQueue.waitUntilMs !== undefined)) continue
    if (party.activity.kind !== 'fighting' || party.activity.nextEncounterAtMs !== waitMs) continue
    next = put(next, { ...party, activity: party.targetMap === null ? { kind: 'idle' } : { kind: 'fighting', nextEncounterAtMs: next.clockMs + searchMs(data, party.targetMap) } })
  }
  return next
}
