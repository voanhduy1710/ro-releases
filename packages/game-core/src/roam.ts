import type { GameData } from './data/game-data.ts'
import type { CommandResult } from './engine/command-types.ts'
import { invalid } from './engine/command-kit.ts'
import { setPartyMap } from './engine/command-party.ts'
import type { PartyRun, Run } from './engine/party-run.ts'
import type { GameState, Party } from './state/types.ts'
import { hasMonsters } from './world/crowding.ts'
import { isTown } from './world/town.ts'
export type Roam = { maps: string[]; mode: 'kills' | 'minutes'; every: number; index: number; kills: number; nextAtMs: number; active: boolean; note?: string }
export type RoamCommand = { kind: 'setRoam'; partyId: string; maps: string[]; mode: 'kills' | 'minutes'; every: number } | { kind: 'stopRoam'; partyId: string }
function put(state: GameState, party: Party): GameState { return { ...state, parties: { ...state.parties, [party.id]: party } } }
export function roamCommand(state: GameState, data: GameData, cmd: RoamCommand): CommandResult {
  const party = state.parties[cmd.partyId]
  if (!party) return invalid(state, 'partyId', 'Choose a party.')
  if (cmd.kind === 'stopRoam') return { state: party.roam ? put(state, { ...party, roam: { ...party.roam, active: false } }) : state, error: null }
  if (!Array.isArray(cmd.maps) || !cmd.maps.length || cmd.maps.length > 1000 || cmd.maps.some(m => typeof m !== 'string' || !data.map(m) || isTown(data, m) || !hasMonsters(data, m)) || new Set(cmd.maps).size !== cmd.maps.length) return invalid(state, 'maps', 'Choose a list of distinct farmable maps.')
  if (!['kills', 'minutes'].includes(cmd.mode) || !Number.isSafeInteger(cmd.every) || cmd.every < 1 || cmd.every > 1_000_000) return invalid(state, 'every', 'Choose 1–1000000 kills or minutes.')
  const sent = setPartyMap(state, data, { kind: 'setPartyMap', partyId: party.id, map: cmd.maps[0]! })
  if (sent.error) return sent
  const p = sent.state.parties[party.id]!
  const roam: Roam = { maps: [...cmd.maps], mode: cmd.mode, every: cmd.every, index: 0, kills: 0, nextAtMs: state.clockMs + cmd.every * 60_000, active: true }
  return { state: put(sent.state, { ...p, bossOrder: null, ...(p.bossQueue ? { bossQueue: { ...p.bossQueue, active: false } } : {}), roam }), error: null }
}
export function stopRoam(result: CommandResult, partyId: string): CommandResult {
  const p = result.state.parties[partyId]
  return !result.error && p?.roam?.active ? { ...result, state: put(result.state, { ...p, roam: { ...p.roam, active: false } }) } : result
}
/** Ordered rotation at safe encounter boundaries. No wall clock, extra RNG draws or abandoned fights. */
export function stepRoam(run: Run, pr: PartyRun, atMs: number): boolean {
  const p = pr.party, r = p.roam
  if (!r?.active || p.bossOrder || p.bossQueue?.active || p.encounter || p.activity.kind !== 'fighting' || p.location !== p.targetMap) return false
  if (r.mode === 'kills' ? r.kills < r.every : atMs < r.nextAtMs) return false
  let roam = { ...r, maps: [...r.maps] }
  for (let tries = 0; tries < r.maps.length; tries++) {
    roam.index = (roam.index + 1) % r.maps.length
    const map = r.maps[roam.index]!
    const clockMs = run.draft.state.clockMs
    const base = put({ ...run.draft.state, clockMs: atMs }, { ...p, roam })
    const sent = setPartyMap(base, run.data, { kind: 'setPartyMap', partyId: p.id, map })
    if (sent.error) { roam.note = `${map}: ${sent.error.message}`; continue }
    roam = { ...roam, kills: 0, nextAtMs: atMs + roam.every * 60_000 }
    const party = { ...sent.state.parties[p.id]!, roam, wipeStreak: p.wipeStreak, wipeFreeFightMs: p.wipeFreeFightMs ?? 0 }
    run.draft.state = { ...put(sent.state, party), clockMs }
    pr.party = party
    if (party.activity.kind === 'travelling') pr.events?.push({ kind: 'travelStarted', atMs, partyId: p.id, from: p.location, route: party.activity.route, to: party.activity.to, arriveAtMs: party.activity.arriveAtMs, reason: 'toMap', zeny: base.account.zeny - sent.state.account.zeny })
    return party.activity.kind !== 'fighting'
  }
  pr.party = { ...p, roam: { ...roam, active: false } }
  return false
}
export function roamFieldsProblem(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null || !('parties' in raw)) return null
  const parties = (raw as GameState).parties
  if (!parties || typeof parties !== 'object') return null
  for (const p of Object.values(parties)) {
    if (!p || p.roam == null) continue
    const r = p.roam
    if (!Array.isArray(r.maps) || !r.maps.length || r.maps.length > 1000 || r.maps.some(m => typeof m !== 'string') || new Set(r.maps).size !== r.maps.length || !['kills', 'minutes'].includes(r.mode) || !Number.isSafeInteger(r.every) || r.every < 1 || r.every > 1_000_000 || !Number.isSafeInteger(r.index) || r.index < 0 || r.index >= r.maps.length || !Number.isSafeInteger(r.kills) || r.kills < 0 || !Number.isSafeInteger(r.nextAtMs) || r.nextAtMs < 0 || typeof r.active !== 'boolean' || (r.note !== undefined && typeof r.note !== 'string')) return 'party.roam: invalid rotation'
  }
  return null
}
