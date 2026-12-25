import type { GameData } from '../data/game-data.ts'
import { openEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { createRng } from '../rng.ts'
import type { GameState, Party, PartyId } from '../state/types.ts'
import { openDraft, putParty } from './draft.ts'
import { worldOver } from './fight-world.ts'
import type { PartyRun, Run } from './party-run.ts'
import { doNext, dueAtOf } from './party-step.ts'
import { advanceAcrossJobChanges } from '../jobs/job-change.ts'
import { advanceAcrossBossRespawns } from '../bosses/timers.ts'
import { advanceAcrossUpkeep, nextUpkeepExchangeAt } from '../companions/upkeep.ts'
import { backgroundDueAt, backgroundRun, backgroundStep, endBackgroundCall, forgetRates, leaveBackground } from '../background/apply.ts'
import { isRateFighting } from '../background/rates.ts'

export type AdvanceOptions = {
  /** Optional caller-owned work counter; never affects game state or simulation choices. */
  diagnostics?: { upkeepSplits: number }
  /**
   * False to return no events at all: for long runs (offline progress, the simulator) where nobody reads hours
   * of blows. The state that comes out is the same either way. Default true.
   */
  collectEvents?: boolean
  /**
   * Internal (stage 5 Task 14): set on the steps `advanceAcrossJobChanges` makes between two job changes falling
   * due, which it finishes itself. Callers leave it out.
   */
  jobChangesHandled?: boolean
  /**
   * Internal (stage 6 Task 3): set on the steps `advanceAcrossBossRespawns` makes between two boss respawns falling
   * due, which it does itself. Callers leave it out.
   */
  bossRespawnsHandled?: boolean
  /**
   * Internal (stage 6 Task 4): set on the steps `advanceAcrossUpkeep` makes between two companion ticks (hunger,
   * feeding, contracts), which it works out itself. Callers leave it out.
   */
  upkeepHandled?: boolean
  /**
   * Stage 4 Task 6: true to also get the `backgroundProgress` events of the parties not in `watch` (what each was
   * paid, for an away summary). Default false: through `advance` a party nobody watches reports only its summary
   * events (`BACKGROUND_SUMMARY_KINDS`, background/apply.ts).
   */
  backgroundProgress?: boolean
}

/**
 * Moves the whole game forward by `dtMs` of game time (whole milliseconds; a fraction is dropped, so a caller
 * with fractions keeps the remainder for its next call).
 *
 * It is a discrete-event simulation over all parties at once: again and again the single earliest thing due
 * anywhere - one action of one fight, the start of a party's next fight, one tick of a rest, an arrival, the end
 * of a town's service, the end of a background party's chunk - is done, until nothing is due before the new clock.
 * Every time is a point in game time stored in the state, and the earliest-first order (ties: lower party id, then
 * lower fighter id) does not depend on where a call ends, so the random rolls are used in the same order however
 * the time is sliced: `advance(s, 3_600_000)` gives the same state as 3,600 calls of 1,000.
 *
 * The state given is not changed. The state returned shares every part that did not change: a character or a
 * party that did nothing is the very same object.
 *
 * `watch` (contract A4, stage 4 Task 6). Left out, every party is worked out blow by blow and reports every event,
 * exactly as before stage 4. Given, the parties in it are worked out blow by blow and report every event; every
 * other party is advanced by measured rates (background/apply.ts) and reports only summary events (`levelUp`,
 * `pointsSpent`, `partyWiped`, `partyHeld`, `restocked`, `restockFailed`, rare `drop`s; `backgroundProgress` too
 * with the option `backgroundProgress`). Which parties are watched is not part of the state (the app keeps it), so
 * a change is told from the state alone, at the start of the call:
 * - A party advanced by rates while it fights has no encounter and the activity `fighting` with no search under
 *   way (`nextEncounterAtMs: null`), and it has a `background` record (`isRateFighting`). When such a party is
 *   watched (or `watch` is left out), it starts by searching for a monster: the open chunk is paid up to now, the
 *   kills not yet rolled are rolled, and its rates are thrown away.
 * - A party that is not watched but is in a fight finishes that fight blow by blow (its normal end: rewards,
 *   deaths, a wipe) with only summary events, and only then goes over to rates; one searching goes over at once,
 *   one resting once its rest is done. A party travelling, being served, held or idle carries on as it was: those
 *   are worked out from their end times either way, and it is the very same object when nothing is due for it.
 * The slicing guarantee for background parties is in background/apply.ts.
 *
 * Stage 6 Task 3: a boss killed by a hunt inside the call (bosses/hunt.ts) is due back at a time rolled at the kill;
 * when that time falls inside the call, the main loop stops there and the rest is worked out as a new call from
 * that moment, so the respawn is done between steps exactly as when the call had been cut there.
 */
export function advance(
  state: GameState,
  data: GameData,
  dtMs: number,
  watch?: readonly PartyId[],
  options: AdvanceOptions = {}
): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const whole = Math.floor(dtMs)
  if (!(whole > 0)) return { state, events }
  const until = state.clockMs + whole
  // Job changes falling due inside this step are finished at their moment, between steps (jobs/job-change.ts).
  if (options.jobChangesHandled !== true) {
    const stepped = advanceAcrossJobChanges(state, data, until, options.collectEvents !== false, (from, dt) =>
      advance(from, data, dt, watch, { ...options, jobChangesHandled: true })
    )
    if (stepped !== null) return asked(stepped, options)
  }
  // Boss respawns falling due inside this step happen at their moment, between steps (bosses/timers.ts).
  if (options.bossRespawnsHandled !== true) {
    const stepped = advanceAcrossBossRespawns(state, data, until, options.collectEvents !== false, (from, dt) =>
      advance(from, data, dt, watch, { ...options, bossRespawnsHandled: true })
    )
    if (stepped !== null) return stepped
  }
  // Companion upkeep falling due inside this step is worked out at its moment, between steps (companions/upkeep.ts).
  if (options.upkeepHandled !== true) {
    const stepped = advanceAcrossUpkeep(state, data, until, options.collectEvents !== false, (from, dt) =>
      advance(from, data, dt, watch, { ...options, upkeepHandled: true }), options.diagnostics
    )
    if (stepped !== null) return asked(stepped, options)
  }

  const collect = options.collectEvents !== false
  // Stage 6 Task 3: a hunt's boss killed in this call comes back at its respawn time; the main loop stops there and
  // the rest of the call is a new call from that moment (below), so the respawn is done between steps as if the call
  // had been cut there (bosses/timers.ts, `advanceAcrossBossRespawns`).
  let stopAtMs = until
  // Stage 6 Task 4: a party's step gave a companion a new upkeep time (a mercenary hired at a fight start, a
  // homunculus back in town, a pet tamed). When its next exchange (companions/upkeep.ts) falls inside this call, the
  // main loop stops there and the rest is a new call with upkeep on, as if the call had been cut there.
  let upkeepStop = false
  const hooks = {
    bossKilled(timer: { respawnAtMs: number | null }): void {
      const at = timer.respawnAtMs === null ? Infinity : Math.ceil(timer.respawnAtMs)
      if (at < stopAtMs) stopAtMs = at
    },
    upkeepChanged(): void {
      if (opened === null) return
      const at = nextUpkeepExchangeAt((opened as Run).draft.state, data)
      // Inside this call at all: the rest must go through the upkeep step, even when an earlier stop (a boss's
      // respawn) is what cuts the call.
      if (at < until) upkeepStop = true
      if (at < stopAtMs) stopAtMs = at
    }
  }
  let opened: Run | null = null
  const openRun = (): Run => {
    if (opened === null) {
      const draft = openDraft(state)
      opened = { draft, data, rng: createRng(state.rngState), world: worldOver(draft, data, hooks) }
    }
    return opened
  }
  const runs: PartyRun[] = []
  const progress = options.backgroundProgress === true
  for (const id of Object.keys(state.parties).sort()) {
    let party = state.parties[id] as Party
    if (watch !== undefined && !watch.includes(id)) {
      // Not watched (stage 4 Task 6, background/apply.ts): untouched when nothing is due for it in this call.
      const background = backgroundRun(openRun(), party, state.clockMs, until, collect ? events : null, progress)
      if (background !== null) runs.push(background)
      continue
    }
    // A party that was advanced by rates and is watched now starts by searching for a monster.
    const wasInBackground = isRateFighting(party)
    if (wasInBackground) party = leaveBackground(openRun(), party, state.clockMs, collect ? events : null, progress)
    else {
      // One that kept rates from a town trip made in the background is measured afresh when it next goes back.
      const forgotten = forgetRates(party)
      if (forgotten !== party) {
        party = forgotten
        putParty(openRun().draft, party)
      }
    }
    const dueAt = dueAtOf(party, state)
    if (dueAt > until && !wasInBackground) continue
    const encounter = party.encounter === null ? null : openEncounter(party.encounter)
    runs.push({ party: { ...party, encounter }, dueAt, events: collect ? events : null })
  }
  if (runs.length === 0) return { state: { ...(opened === null ? state : (opened as Run).draft.state), clockMs: until }, events }

  const run = openRun()
  for (;;) {
    // The earliest party; `runs` is in plain string order of the party ids (so 'p10' comes before 'p2'), and of several due at the same moment the first of them goes first.
    let first: PartyRun | undefined
    for (const candidate of runs) {
      if (candidate.dueAt <= stopAtMs && (first === undefined || candidate.dueAt < first.dueAt)) first = candidate
    }
    if (first === undefined) break
    if (first.background === undefined) {
      doNext(run, first)
      first.dueAt = dueAtOf(first.party, run.draft.state)
    } else {
      backgroundStep(run, first)
      first.dueAt = backgroundDueAt(first)
    }
  }

  const endMs = stopAtMs
  for (const done of runs) {
    if (done.background !== undefined) endBackgroundCall(run, done, endMs)
    putParty(run.draft, done.party)
  }
  run.draft.state.clockMs = endMs
  run.draft.state.rngState = run.rng.state()
  if (endMs >= until) return { state: run.draft.state, events }
  // A boss killed in this call is due back before its end: the rest goes through the respawn step again. The same for
  // a companion's upkeep that falls due before it (stage 6 Task 4): the rest goes through the upkeep step again.
  const rest = advance(run.draft.state, data, until - endMs, watch, {
    ...options,
    bossRespawnsHandled: false,
    ...(upkeepStop ? { upkeepHandled: false } : {})
  })
  for (const event of rest.events) events.push(event)
  return { state: rest.state, events }
}

/** What a step between two moments gives back: zeny paid at such a moment (`withOwedZenyPaid`) is told only when asked for. */
function asked(stepped: { state: GameState; events: GameEvent[] }, options: AdvanceOptions): { state: GameState; events: GameEvent[] } {
  if (options.backgroundProgress === true) return stepped
  return { state: stepped.state, events: stepped.events.filter((event) => event.kind !== 'backgroundProgress') }
}
