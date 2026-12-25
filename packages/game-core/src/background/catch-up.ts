import type { GameData } from '../data/game-data.ts'
import { advance } from '../engine/advance.ts'
import type { GameEvent } from '../fight/events.ts'
import { REBIRTH_JOB } from '../jobs/job-change-table.ts'
import type { CharacterId, ExpPair, GameState, ItemInstanceId, PartyId } from '../state/types.ts'

/**
 * Offline catch-up and its summary (contract A4, stage 4 Task 7).
 *
 * How it is built (builder's call, replacing the plan's per-party fold). The plan had every party caught up one
 * after another over the whole time (`catchUpParty`, with `catchUp` the fold over it). As built in Task 6, `advance`
 * with `watch = []` already moves every party by rates, interleaved by time in one earliest-first order, with the
 * account's timed things (job changes, boss respawns, companion upkeep) done at their exact moments between steps.
 * A per-party fold cannot be exact with those: a job change or a companion's upkeep would have to see party 1 at the
 * end of the time and party 2 at its start, and a shared purse or storage would be spent in a different order than
 * the frame loop spends it. So `catchUp` IS `advance(state, data, elapsedMs, [])` (the app's `skip` path gives the
 * very same state), and the summary is added up from the events that call reports: `backgroundProgress`, `levelUp`,
 * `jobChanged`, `partyWiped`, `partyHeld`, `restocked`, `restockFailed`. Shared zeny and stored potions go to whoever
 * needs them first in game time; at the same moment, the lower party id first (Review Focus 5).
 *
 * For a screen that must stay responsive, the same thing is resumable by time instead of by party: `startCatchUp`,
 * then `stepCatchUp` again and again with a bounded step (progress `doneMs ÷ totalMs`) until `doneMs === totalMs`.
 * `advance` gives the same state however the time is cut (background/apply.ts states the guarantee), and the summary
 * is a plain sum of the events, so the stepped result equals `catchUp` exactly (tested).
 */

export type CatchUpAlertKind = 'held' | 'restockFailed'

export type LevelUpLine = { characterId: CharacterId; kind: 'base' | 'job'; from: number; to: number }

/**
 * What one party did while the player was away.
 *
 * - `exp`: exp each member EARNED in the span, levels counted, death losses taken off (it can be below 0 for a party
 *   that mostly died). It equals the change in the character's total exp (the bar plus every level below it, by its
 *   job's table) - unless a job change or Rebirth finished for it inside the span: such a change starts the track it
 *   resets (job; base and job for Rebirth) again from 0, and `exp` still counts what was earned before and after it.
 *   So `exp` = Δ total exp + the total exp of the reset tracks at the moment of the change. With the default
 *   `tuning.jobChangeAwayDuringWait` a character waiting for a change is in no party and earns nothing; since owner
 *   2026-12-11 it goes back to its party at the moment the change is done (`jobChangeRejoined`), so this does arise:
 *   its `exp` in that party is what it earned after the change, while Δ total exp also counts the reset.
 * - `levelUps`: one line per level-up event and track, `from` the level before it and `to` the level after.
 * - `drops`: item id to amount rolled from the kills and stolen (equipment counted once per piece; `pieces` are those pieces,
 *   in the shared storage unless an auto-sell rule sold them).
 * - `zenyEarned`: what auto-sell rules made of the drops, and zeny stolen (less what the fights cost meanwhile). `zenySpent`: shop purchases in town, Kafra fees of its
 *   trips, and what its fights cost (skills that cost zeny). Both are whole zeny, 0 or more.
 * - `townTrips`: trips to town because a restock item ran out; the return after a wipe is counted in `wipes`.
 * - `deaths`: member deaths (those of wipes included), `wipes`: wipes.
 * - `alerts`: the moments the player is needed: `held` after `tuning.wipesBeforeHold` wipes in a row, and
 *   `restockFailed` when a service in town could not fill a restock list; `atMs` is the exact game time.
 */
export type PartySummary = {
  kills: number
  exp: Record<CharacterId, ExpPair>
  levelUps: LevelUpLine[]
  drops: Record<number, number>
  pieces: ItemInstanceId[]
  zenyEarned: number
  zenySpent: number
  townTrips: number
  deaths: number
  wipes: number
  alerts: { kind: CatchUpAlertKind; atMs: number }[]
  /**
   * Final review F3: exp each member's homunculus was paid by rates while the party went unwatched (by owner id) and the
   * levels it gained from it; left out when none was. Only what the background rates paid: a fight finished blow by
   * blow (rule 0 of background/apply.ts) pays through the fight code and is not counted here.
   */
  homunculusExp?: Record<CharacterId, number>
  homunculusLevels?: Record<CharacterId, number>
}

/**
 * The time away worked out (`elapsedMs`, whole ms) and, for every party there was at its start, its summary.
 * `bossesUp` (stage 6 Task 3): every boss that came back in the span, by key and exact game time, in time order;
 * left out when none did. `jobChanges` (stage 5 Task 13, "Done while you were away"): every job change or Rebirth
 * that finished in the span, in time order; left out when none did.
 */
export type CatchUpSummary = {
  elapsedMs: number
  parties: Record<PartyId, PartySummary>
  bossesUp?: { key: string; atMs: number }[]
  jobChanges?: { characterId: CharacterId; job: string; atMs: number }[]
}

/** A catch-up under way: `state` is at `doneMs` of `totalMs`; `summary.elapsedMs` is the whole `totalMs`. */
export type CatchUpRun = { state: GameState; summary: CatchUpSummary; doneMs: number; totalMs: number }

export function emptyPartySummary(): PartySummary {
  return { kills: 0, exp: {}, levelUps: [], drops: {}, pieces: [], zenyEarned: 0, zenySpent: 0, townTrips: 0, deaths: 0, wipes: 0, alerts: [] }
}

/** Nothing happened yet: an empty summary for every party of `state`. */
export function emptyCatchUpSummary(state: GameState, elapsedMs: number): CatchUpSummary {
  const parties: Record<PartyId, PartySummary> = {}
  for (const id of Object.keys(state.parties).sort()) parties[id] = emptyPartySummary()
  return { elapsedMs, parties }
}

function wholeMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0
  const whole = Math.floor(ms)
  return whole > 0 ? whole : 0
}

/** A catch-up of `elapsedMs` (whole ms; nothing for 0, below 0, not a number or not finite) from `state`, not started yet. */
export function startCatchUp(state: GameState, elapsedMs: number): CatchUpRun {
  const totalMs = wholeMs(elapsedMs)
  return { state, summary: emptyCatchUpSummary(state, totalMs), doneMs: 0, totalMs }
}

/**
 * Works out the next at most `maxStepMs` of game time (at least 1 ms) of a catch-up. The run given is not changed.
 * A run that is done comes back as it is.
 */
export function stepCatchUp(run: CatchUpRun, data: GameData, maxStepMs: number): CatchUpRun {
  const left = run.totalMs - run.doneMs
  if (!(left > 0)) return run
  const step = Math.min(left, Math.max(1, Math.floor(maxStepMs) || 1))
  const { state, events } = advance(run.state, data, step, [], { backgroundProgress: true })
  const summary = copySummary(run.summary)
  addEvents(summary, run.state, events)
  return { state, summary, doneMs: run.doneMs + step, totalMs: run.totalMs }
}

/**
 * Contract A4: every party, watched or not, advanced by `elapsedMs` of game time by measured rates, with the
 * account's timed things at their moments; `clockMs` moves by exactly `elapsedMs` (whole ms). The very same state
 * and an empty summary for 0. The state is the one `advance(state, data, elapsedMs, [])` gives.
 */
export function catchUp(state: GameState, data: GameData, elapsedMs: number): { state: GameState; summary: CatchUpSummary } {
  const done = stepCatchUp(startCatchUp(state, elapsedMs), data, Infinity)
  return { state: done.state, summary: done.summary }
}

function copySummary(summary: CatchUpSummary): CatchUpSummary {
  const parties: Record<PartyId, PartySummary> = {}
  for (const [id, party] of Object.entries(summary.parties)) {
    const exp: Record<CharacterId, ExpPair> = {}
    for (const [characterId, pair] of Object.entries(party.exp)) exp[characterId] = { ...pair }
    parties[id] = {
      ...party,
      exp,
      levelUps: party.levelUps.map((line) => ({ ...line })),
      drops: { ...party.drops },
      pieces: [...party.pieces],
      alerts: party.alerts.map((alert) => ({ ...alert }))
    }
    const copied = parties[id] as PartySummary
    if (party.homunculusExp !== undefined) copied.homunculusExp = { ...party.homunculusExp }
    if (party.homunculusLevels !== undefined) copied.homunculusLevels = { ...party.homunculusLevels }
  }
  const copy: CatchUpSummary = { elapsedMs: summary.elapsedMs, parties }
  if (summary.bossesUp !== undefined) copy.bossesUp = summary.bossesUp.map((up) => ({ ...up }))
  if (summary.jobChanges !== undefined) copy.jobChanges = summary.jobChanges.map((change) => ({ ...change }))
  return copy
}

function summaryOf(summary: CatchUpSummary, partyId: PartyId): PartySummary {
  let party = summary.parties[partyId]
  if (party === undefined) summary.parties[partyId] = party = emptyPartySummary()
  return party
}

/** Adds the events of one `advance` call from `before` to the summary (changed in place). */
function addEvents(summary: CatchUpSummary, before: GameState, events: readonly GameEvent[]): void {
  // Levels as they are now, per character, from the call's start state, kept up to date by the events.
  const levels = new Map<CharacterId, { base: number; job: number }>()
  const levelsOf = (id: CharacterId): { base: number; job: number } | undefined => {
    let known = levels.get(id)
    if (known === undefined) {
      const character = before.characters[id]
      if (character === undefined) return undefined
      known = { base: character.baseLevel, job: character.jobLevel }
      levels.set(id, known)
    }
    return known
  }
  for (const event of events) {
    switch (event.kind) {
      case 'backgroundProgress': {
        const party = summaryOf(summary, event.partyId)
        for (const amount of Object.values(event.kills)) party.kills += amount
        for (const [id, pair] of Object.entries(event.exp)) {
          const held = party.exp[id] ?? { base: 0, job: 0 }
          party.exp[id] = { base: held.base + pair.base, job: held.job + pair.job }
        }
        for (const [key, amount] of Object.entries(event.drops)) {
          const itemId = Number(key)
          party.drops[itemId] = (party.drops[itemId] ?? 0) + amount
        }
        for (const piece of event.pieces) party.pieces.push(piece)
        party.zenyEarned += event.autoSoldZeny + Math.max(0, event.zeny)
        party.zenySpent += event.travelZeny + Math.max(0, -event.zeny)
        party.townTrips += event.townTrips
        party.deaths += event.deaths
        if (event.homunculusExp !== undefined) {
          const own = (party.homunculusExp ??= {})
          for (const [id, amount] of Object.entries(event.homunculusExp)) own[id] = (own[id] ?? 0) + amount
        }
        if (event.homunculusLevels !== undefined) {
          const own = (party.homunculusLevels ??= {})
          for (const [id, amount] of Object.entries(event.homunculusLevels)) own[id] = (own[id] ?? 0) + amount
        }
        break
      }
      case 'restocked':
        summaryOf(summary, event.partyId).zenySpent += event.zenySpent
        break
      case 'partyWiped':
        summaryOf(summary, event.partyId).wipes++
        break
      case 'partyHeld':
        summaryOf(summary, event.partyId).alerts.push({ kind: 'held', atMs: event.atMs })
        break
      case 'restockFailed':
        summaryOf(summary, event.partyId).alerts.push({ kind: 'restockFailed', atMs: event.atMs })
        break
      case 'bossRespawned':
        ;(summary.bossesUp ??= []).push({ key: event.key, atMs: event.atMs })
        break
      case 'jobChanged': {
        ;(summary.jobChanges ??= []).push({ characterId: event.characterId, job: event.job, atMs: event.atMs })
        const known = levelsOf(event.characterId)
        if (known === undefined) break
        known.job = 1
        if (event.job === REBIRTH_JOB) known.base = 1
        break
      }
      case 'levelUp': {
        const known = levelsOf(event.characterId)
        const partyId = event.partyId !== undefined ? event.partyId : before.characters[event.characterId]?.partyId
        if (known !== undefined && partyId !== null && partyId !== undefined) {
          const party = summaryOf(summary, partyId)
          if (event.baseLevel !== known.base) party.levelUps.push({ characterId: event.characterId, kind: 'base', from: known.base, to: event.baseLevel })
          if (event.jobLevel !== known.job) party.levelUps.push({ characterId: event.characterId, kind: 'job', from: known.job, to: event.jobLevel })
        }
        if (known !== undefined) {
          known.base = event.baseLevel
          known.job = event.jobLevel
        }
        break
      }
      default:
        break
    }
  }
}
