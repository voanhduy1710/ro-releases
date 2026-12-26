import { gainHomunculusExp } from '../companions/combatant.ts'
import { HOMUNCULUS_MAX_LEVEL, homunculusActor } from '../companions/homunculus.ts'
import { hireAtFightStart, MERCENARY_CONTRACT_MS, onMercenaryDied } from '../companions/mercenary.ts'
import type { UpkeepRun } from '../companions/upkeep-kit.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { giveZeny, openDraft, putCharacter, putParty, storeItem, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter, playerWeightState } from '../engine/fighter.ts'
import { giveExp } from '../engine/grant-exp.ts'
import type { BackgroundRun, PartyRun, Run } from '../engine/party-run.ts'
import { doNext, dueAtOf, restMembers } from '../engine/party-step.ts'
import { nextPartyStatusAt, tickPartyStatuses } from '../engine/party-statuses.ts'
import { goToTown, arrive, serveInTown } from '../engine/trips.ts'
import { openEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { outOfStock } from '../party/activity.ts'
import { countWipeFreeFight, wipeParty } from '../party/wipe.ts'
import { dropChance } from '../rewards/drops.ts'
import { createRng, mixSeed, type Rng } from '../rng.ts'
import { regenBasisPoints, restGain, restTickNumber } from '../rules/rest.ts'
import type { Character, CharacterId, ExpPair, GameState, ItemInstanceId, Party, PartyBackground, PartyId, PartyRates, SeenLives } from '../state/types.ts'
import { applyAutoSell } from '../storage/auto-sell.ts'
import { tuning } from '../tuning.ts'
import { searchMs } from '../world/crowding.ts'
import { bagScaleOf, carryAt, chunkEnd, drawBagScale, drawHomunculusDeath, drawMercenaryDeath, drawWipe, latestStretchEndMs, paidAt, reuseWindowMs } from './chunk.ts'
import { measureNext } from './measure.ts'
import { emptyLife, MAX_LIVES, nextLife, ratesOfLives, withLifeEnded, withTimePaid } from './stretch.ts'
import { backgroundSeed, emptyBackground, isRateFighting, partyHash, SEED_PURPOSE, withoutRates } from './rates.ts'
import { huntIsDue } from '../bosses/hunt.ts'

/**
 * Stage 4 Task 6: a party nobody watches, advanced by measured rates (the plan's chunking, builder's call).
 *
 * 0. A party that stops being watched in the middle of a fight finishes THAT fight blow by blow (the real step code,
 *    the game's random source, its normal end: rewards, deaths, a wipe), reporting only summary events; only then,
 *    with no encounter, does it go over to rates. A party searching goes over at once; a party resting goes over
 *    once its rest is done (`finishRest`: the real rest rule worked out to its end, the party's first chunk begins
 *    then). A member who is down stays down: it stands up as the sample says (`standsAfterMs`) or in town.
 * 1. Travelling, being served in town and held are worked out from their end times, by the same code as for a
 *    watched party (`arrive`, `serveInTown`, engine/trips.ts): that code already is arithmetic on end times. A party
 *    idle, held, or with nothing due before the call's end is not touched at all (the very same object).
 * 2. On its map the party fights by rates (`isRateFighting`). With no rates, or stale rates old enough
 *    (`reuseWindowMs`, chunk.ts), they are measured first (`measureNext`, a hidden run of its real fights through
 *    trips and wipes, measure.ts). Item 307: a party with no sit rule that uses its HP and SP up over hours is measured
 *    in stretches (`PartyRates.stretch`) from the HP and SP it really has: they go down as it is paid, and the deaths,
 *    trips and wipes of the samples happen as they were seen. After whole lives of `tuning.stretchLivesMs` together it is
 *    paid at the mean of them, and each new life is as long as one of those and ends as it did (`nextLife`, stretch.ts).
 * 3. A chunk ends at the first of: the next base or job level of any member, a carried item running out, stale rates
 *    falling due for measuring, a down member standing up, `rateChunkMaxMs`, and the wipe drawn for it when it began
 *    (`drawWipe`, chunk.ts). Its end time is kept in the state, so a chunk may outlast a call: each call pays it up to
 *    where the call ends.
 * 4. While a chunk runs, the party's own things are paid as time goes (exp through the level-up code, with the build
 *    plan spending the points; kills; items used); what is shared with other parties - the drops rolled from the
 *    kills (into the storage, through the auto-sell rules) and the zeny the fights cost - is paid when it ends. A drop
 *    line of chance `c` (out of 10,000, after the drop rate) over `n` kills gives `n × c ÷ 10,000`: the whole part,
 *    and one more with the fraction as its chance. Rare drops stay rare and random; common ones are exact.
 * 5. At its end: a level up (or an item without a restock rule running out) makes the rates stale; a member out of an
 *    item on its restock list sends the party to town (the stage 3 trip); a drawn wipe is a wipe through the real
 *    code (party/wipe.ts): every member down, in town at once, the streak grows, and the hold after three in a row
 *    and the streak's reset after `wipeStreakResetMs` of fighting time follow from the real spacing of the wipes.
 *
 * 6. Stage 6 Task 3, a boss hunt (bosses/hunt.ts): while the boss of the party's hunt is due - alive, with the party
 *    on its map - the party does not fight by rates. It searches, rests and fights blow by blow as in rule 0 (the
 *    real step code, the game's random source, summary events only) until the boss fight is over, and only then goes
 *    over to rates (or travels back). A party fighting by rates when its boss comes back leaves its rates at that
 *    moment (`leaveBackground`): the respawn is always a call boundary of `advance` (bosses/timers.ts, and the
 *    stop at a kill's respawn in engine/advance.ts), so this does not depend on how the time is cut either.
 *
 * Slicing. Everything the party does happens at a time kept in the state (chunk ends, drawn wipes, arrivals,
 * services), what is owed inside a chunk is worked out from the chunk's start (chunk.ts), and the reuse window of
 * stale rates is read from the state (`anchorMs`), so the result does not depend on how the time is cut into calls.
 * A party's own random source (`background.seed`, one salt per purpose, rates.ts) is used for its samples, wipe
 * draws and drop rolls, never the game's, so a party fighting by rates does not change the rolls of a watched one.
 */

/** What a background party was paid since its last `backgroundProgress` event. */
export type Tally = {
  fromMs: number
  kills: Record<number, number>
  exp: Record<CharacterId, ExpPair>
  used: Record<CharacterId, Record<number, number>>
  deaths: number
  zeny: number
  drops: Record<number, number>
  pieces: ItemInstanceId[]
  autoSoldZeny: number
  /** Stage 4 Task 7: Kafra fees of the trips it set out on (read off its `travelStarted` events before they are dropped). */
  travelZeny: number
  /** Stage 4 Task 7: trips to town because a restock item ran out (`startChunk`; a return after a wipe is not one). */
  townTrips: number
  /** Final review F3: exp each homunculus was paid (by owner id), and the levels it gained from it; left out when none was. */
  homunculusExp?: Record<CharacterId, number>
  homunculusLevels?: Record<CharacterId, number>
}

export function emptyTally(fromMs: number): Tally {
  return { fromMs, kills: {}, exp: {}, used: {}, deaths: 0, zeny: 0, drops: {}, pieces: [], autoSoldZeny: 0, travelZeny: 0, townTrips: 0 }
}

function tallyIsEmpty(tally: Tally): boolean {
  return (
    Object.keys(tally.kills).length === 0 &&
    Object.keys(tally.exp).length === 0 &&
    Object.keys(tally.used).length === 0 &&
    tally.deaths === 0 &&
    tally.zeny === 0 &&
    Object.keys(tally.drops).length === 0 &&
    tally.autoSoldZeny === 0 &&
    tally.travelZeny === 0 &&
    tally.townTrips === 0 &&
    tally.homunculusExp === undefined
  )
}

/**
 * The events a party nobody watches reports (contract A4, stage 4 Task 6): the summary of what happened to it. The
 * rest of what the shared code says (blows, trips, rests) is dropped. `backgroundProgress` is reported only when
 * asked for (`AdvanceOptions.backgroundProgress`; `advanceByRates` always): it is bookkeeping for the away summary.
 */
export const BACKGROUND_SUMMARY_KINDS: ReadonlySet<GameEvent['kind']> = new Set<GameEvent['kind']>([
  'levelUp',
  'pointsSpent',
  'partyWiped',
  'partyHeld',
  'restocked',
  'restockFailed',
  'drop',
  // Stage 6 Task 3: a boss hunt's kill and its MVP award.
  'bossDefeated',
  'mvp'
])

function backgroundOf(party: Party): PartyBackground {
  if (party.background === undefined) throw new Error(`party ${party.id} has no background record`)
  return party.background
}

/** A boss queue or roam is running: its switches happen at encounter boundaries, so it is played blow by blow. */
function automated(party: Party): boolean {
  return party.bossQueue?.active === true || party.roam?.active === true
}

/** A party fighting blow by blow (searching, or resting between fights), as a watched party does. */
function inWatchedFightShape(party: Party): boolean {
  const activity = party.activity
  return party.encounter === null && (activity.kind === 'resting' || (activity.kind === 'fighting' && activity.nextEncounterAtMs !== null))
}

function newBackgroundRun(out: GameEvent[] | null, progress: boolean, atMs: number): BackgroundRun {
  return { out, tally: progress ? emptyTally(atMs) : null, fight: null }
}

/**
 * The party taken into a call from `atMs` to `untilMs` as a party nobody watches, or null when the call leaves it
 * exactly as it is (the very same object): idle, held, or travelling, being served or in a fight with nothing due
 * before `untilMs`. A party in a fight finishes it blow by blow (rule 0); one searching or resting goes over to rates
 * now (its rest worked out to its end first). Its summary events go to `out`; `progress` asks for
 * `backgroundProgress` events too. A damaged open chunk (one that should have ended before `atMs`, or reaches
 * absurdly far) is closed where it was paid to, and a new one begins at `atMs`: a save from the far past costs one
 * chunk, not one per hour in between.
 */
export function backgroundRun(
  run: Run,
  party: Party,
  atMs: number,
  untilMs: number,
  out: GameEvent[] | null,
  progress: boolean
): PartyRun | null {
  const make = (copy: Party, dueAt: number): PartyRun => ({
    party: copy,
    dueAt,
    events: out === null ? null : [],
    background: newBackgroundRun(out, progress, atMs)
  })
  if (party.encounter !== null) {
    const encounter = openEncounter(party.encounter)
    const partyRun = make({ ...party, encounter }, 0)
    partyRun.dueAt = backgroundDueAt(partyRun)
    if (partyRun.dueAt > untilMs) return null
    noteFightStart(run, partyRun)
    return partyRun
  }
  if (isRateFighting(party) && (automated(party) || huntIsDue(run.draft.state, run.data, party, atMs))) {
    // Rule 6: the boss of its hunt is back; it leaves its rates now and searches blow by blow.
    const left = leaveBackground(run, party, atMs, out, progress)
    return make(left, dueAtOf(left))
  }
  if (isRateFighting(party)) {
    const partyRun = make({ ...party }, 0)
    repairChunk(run, partyRun, atMs)
    if (backgroundOf(partyRun.party).chunk === null) startChunk(run, partyRun, atMs)
    partyRun.dueAt = backgroundDueAt(partyRun)
    return partyRun
  }
  if (inWatchedFightShape(party)) {
    const partyRun = make({ ...party }, 0)
    toRates(run, partyRun, atMs)
    partyRun.dueAt = backgroundDueAt(partyRun)
    flush(partyRun)
    return partyRun
  }
  const dueAt = dueAtOf(party)
  if (dueAt > untilMs || (party.activity.kind !== 'travelling' && party.activity.kind !== 'restocking')) return null
  return make({ ...party }, dueAt)
}

/** Rule 6 of the review fixes: an open chunk that cannot be right is closed where it was paid to; rates from the future are dropped. */
function repairChunk(run: Run, partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  let bg = backgroundOf(party)
  // A chunk may begin a little after the clock (a rest worked out to its end, `finishRest`), measured then; anything
  // further ahead than a chunk can reach is damage.
  const ahead = atMs + tuning.rateChunkMaxMs
  if (bg.rates !== null && bg.rates.measuredAtMs > ahead) {
    // The party carries the same bag: its scale is kept, as everywhere but a trip or a wipe (review L7, `withoutRates`).
    party.background = bg = { ...bg, rates: null, chunk: null, stale: false }
  }
  if (bg.anchorMs !== null && bg.anchorMs > ahead) party.background = bg = { ...bg, anchorMs: null }
  // A stretch that would never end is ended where the longest one could.
  if (bg.rates?.stretch !== undefined) {
    const latest = latestStretchEndMs(bg, bg.rates, atMs)
    if (bg.rates.stretch.untilMs > latest) party.background = bg = { ...bg, rates: { ...bg.rates, stretch: { ...bg.rates.stretch, untilMs: latest } } }
  }
  const chunk = bg.chunk
  if (chunk === null) return
  const broken =
    bg.rates === null ||
    chunk.endMs <= atMs ||
    chunk.startMs > atMs + tuning.rateChunkMaxMs ||
    chunk.endMs - chunk.startMs > tuning.rateChunkMaxMs ||
    chunk.paidToMs < chunk.startMs ||
    chunk.paidToMs > chunk.endMs
  if (!broken) return
  if (bg.rates !== null && chunk.paidToMs >= chunk.startMs && chunk.paidToMs <= chunk.endMs) closeChunk(run, partyRun, chunk.paidToMs)
  party.background = { ...backgroundOf(party), chunk: null }
}

/**
 * A party that fought by rates and is watched now (at the call's start `atMs`): what its open chunk owes up to now
 * is paid, the kills not yet rolled are rolled, its rates are thrown away (the wipes its samples saw are kept: the
 * party did not change), and it starts by searching for a monster (idle with no map). Its summary events go to
 * `out`. Returns the party; the draft holds the rest.
 */
export function leaveBackground(run: Run, party: Party, atMs: number, out: GameEvent[] | null, progress: boolean): Party {
  const partyRun: PartyRun = { party: { ...party }, dueAt: atMs, events: out === null ? null : [], background: newBackgroundRun(out, progress, atMs) }
  const bg = backgroundOf(partyRun.party)
  const chunk = bg.chunk
  if (chunk !== null && bg.rates !== null) {
    payTo(run, partyRun, Math.max(chunk.paidToMs, Math.min(atMs, chunk.endMs)))
    closeChunk(run, partyRun, backgroundOf(partyRun.party).chunk?.paidToMs ?? atMs)
  }
  rollKills(run, partyRun, atMs, SEED_PURPOSE.dropsOnLeaving)
  emitProgress(partyRun, atMs)
  flush(partyRun)
  const left = partyRun.party
  const map = left.targetMap
  // The bag's scale is kept (review L7, `withoutRates`): the party goes on with the same, partly used bag, and a new
  // scale drawn each time it goes back to the background would make a party watched now and then use more items.
  left.background = { ...backgroundOf(left), rates: null, stale: false, chunk: null, anchorMs: null }
  left.activity = map === null ? { kind: 'idle' } : { kind: 'fighting', nextEncounterAtMs: atMs + searchMs(run.data, map) }
  return left
}

/**
 * A watched party that still holds rates (it went to town in the background and is watched now): they are thrown
 * away, so that it is measured afresh the next time it fights by rates (it may level up while watched). The wipes
 * its samples saw are kept, and so is the bag's scale (review L7, `withoutRates`). The very same object when it
 * holds none.
 */
export function forgetRates(party: Party): Party {
  const bg = party.background
  if (bg === undefined || (bg.rates === null && bg.chunk === null && bg.anchorMs === null)) return party
  return { ...party, background: { ...bg, rates: null, stale: false, chunk: null, anchorMs: null } }
}

/** Game time of the next thing a party nobody watches does. */
export function backgroundDueAt(partyRun: PartyRun): number {
  const party = partyRun.party
  if (party.encounter !== null) return dueAtOf(party)
  if (isRateFighting(party)) return party.background?.chunk?.endMs ?? Infinity
  // Rule 6: searching or resting blow by blow while its boss is due.
  if (inWatchedFightShape(party)) return dueAtOf(party)
  const kind = party.activity.kind
  return kind === 'travelling' || kind === 'restocking' ? dueAtOf(party) : Infinity
}

/** Does the next thing of a party nobody watches, at `partyRun.dueAt`. */
export function backgroundStep(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  const atMs = partyRun.dueAt
  const enc = party.encounter
  const exact = automated(party)
  const fightZeny = exact && enc !== null ? run.draft.state.account.zeny : undefined
  if (enc !== null) {
    if (exact) noteFightStart(run, partyRun)
    doNext(run, partyRun)
    if (exact) noteFightEnd(run, partyRun, enc)
    if (partyRun.party.encounter === null) {
      noteFightEnd(run, partyRun, enc)
      if (inWatchedFightShape(partyRun.party)) toRates(run, partyRun, enc.nowMs)
    }
  } else if (isRateFighting(party)) {
    if (backgroundOf(party).chunk === null) startChunk(run, partyRun, atMs)
    else finishChunk(run, partyRun)
  } else if (inWatchedFightShape(party)) {
    // Rule 6: a search or rest tick of a party whose boss is due, blow by blow; the boss fight it begins is noted
    // for the tally as a fight in progress is (rule 0).
    doNext(run, partyRun)
    if (partyRun.party.encounter !== null) noteFightStart(run, partyRun)
    else if (inWatchedFightShape(partyRun.party)) toRates(run, partyRun, atMs)
  } else if (party.activity.kind === 'travelling') {
    arrive(run, partyRun)
    // On its map it looks for monsters: by rates, it fights from the moment it arrived.
    if (inWatchedFightShape(party)) toRates(run, partyRun, atMs)
  } else if (party.activity.kind === 'restocking') {
    serveInTown(run, partyRun)
  }
  flush(partyRun, fightZeny === undefined ? undefined : run.draft.state.account.zeny - fightZeny)
}

/** The end of a call at `untilMs`: an open chunk is paid up to there, and what was paid is reported. */
export function endBackgroundCall(run: Run, partyRun: PartyRun, untilMs: number): void {
  if (isRateFighting(partyRun.party)) {
    const chunk = backgroundOf(partyRun.party).chunk
    if (chunk !== null) payTo(run, partyRun, Math.min(untilMs, chunk.endMs))
  }
  emitProgress(partyRun, untilMs)
  flush(partyRun)
}

/**
 * Stage 4 Task 6: one party advanced by `dtMs` of game time as a party nobody watches, from the state's clock (rule
 * 0 to 5 above: a fight in progress is finished blow by blow first). The state given is not changed. The clock is
 * NOT moved, the game's random state is not changed (a fight in progress is finished with a random source of the
 * party's own) and no other party is touched: the caller moves the clock once every party is done (as `upkeep`
 * leaves the clock to `advance`), which is what offline catch-up does, one party after another. The events are the
 * party's summary events (`BACKGROUND_SUMMARY_KINDS`) and its `backgroundProgress` events. No job change, boss
 * respawn or companion upkeep is worked out here: `advance` with a `watch` list does those at their moments around
 * the background parties.
 */
export function advanceByRates(state: GameState, data: GameData, partyId: PartyId, dtMs: number): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const party = state.parties[partyId]
  const whole = Math.floor(dtMs)
  if (party === undefined || !(whole > 0)) return { state, events }
  const draft = openDraft(state)
  const own = createRng(backgroundSeed(party.background?.seed ?? state.rngState, partyId, state.clockMs, SEED_PURPOSE.finishFight))
  const run: Run = { draft, data, rng: own, world: worldOver(draft, data) }
  const untilMs = state.clockMs + whole
  const partyRun = backgroundRun(run, party, state.clockMs, untilMs, events, true)
  if (partyRun === null) return { state, events }
  while (partyRun.dueAt <= untilMs) {
    backgroundStep(run, partyRun)
    partyRun.dueAt = backgroundDueAt(partyRun)
  }
  endBackgroundCall(run, partyRun, untilMs)
  putParty(draft, partyRun.party)
  return { state: draft.state, events }
}

// Going over to rates

/**
 * The party, searching or resting blow by blow at `atMs`, goes over to rates: a rest is worked out to its end first
 * (`finishRest`), and its first chunk begins then. It gets its background record if it has none (its seed from the
 * game's random state at this moment and its id: the moment is in the slicing-independent order of `advance`).
 */
function toRates(run: Run, partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  // A running boss queue or roam is played blow by blow; once it has ended the party goes back to rates as any other.
  if (automated(party)) return
  // Rule 6: not while the boss of its hunt is due; it goes on blow by blow.
  if (huntIsDue(run.draft.state, run.data, party, atMs)) return
  const startMs = party.activity.kind === 'resting' ? finishRest(run, party) : atMs
  party.activity = { kind: 'fighting', nextEncounterAtMs: null }
  party.background ??= emptyBackground(mixSeed(run.rng.state(), partyHash(party.id)))
  startChunk(run, partyRun, startMs)
}

/**
 * The rest debt (review fix of stage 4 Task 6): the party's rest, worked out by the real rest rule (rules/rest.ts,
 * as `restTick` does, without the wanderers of a rest) from its next tick until the tick at which nobody who can
 * regenerate has anything left to regain. Every living member gets the HP and SP of that moment, which is returned:
 * the party fights by rates only from then. A member who carries half its weight limit or more regains nothing and
 * does not hold the rest up, as in `restTick`. A pool that gets nothing would never fill by the sums here
 * (`finishBlockedRest`).
 */
function finishRest(run: Run, party: Party): number {
  const activity = party.activity
  if (activity.kind !== 'resting') return 0
  const { sinceMs } = activity
  type Pool = { character: Character; hp: number; sp: number; maxHp: number; maxSp: number; share: { hp: number; sp: number } }
  const pools: Pool[] = []
  const state = run.draft.state
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined || character.hp <= 0) continue
    if (playerWeightState(character, state, run.data) !== 'ok') continue
    const fighter = playerFighter(character, state, run.data)
    pools.push({ character, hp: character.hp, sp: character.sp, maxHp: fighter.maxHp, maxSp: fighter.maxSp, share: regenBasisPoints(character) })
  }
  const blocked = (pool: Pool): boolean => (pool.share.hp <= 0 && pool.hp < pool.maxHp) || (pool.share.sp <= 0 && pool.sp < pool.maxSp)
  if (pools.some(blocked)) return finishBlockedRest(run, party, sinceMs, activity.nextTickAtMs)
  let tickAt = activity.nextTickAtMs
  for (let n = 0; n < REST_TICKS_MAX; n++) {
    const tick = restTickNumber(sinceMs, tickAt)
    let allFull = true
    for (const pool of pools) {
      pool.hp += Math.min(restGain(pool.maxHp, pool.share.hp, tick), Math.max(pool.maxHp - pool.hp, 0))
      pool.sp += Math.min(restGain(pool.maxSp, pool.share.sp, tick), Math.max(pool.maxSp - pool.sp, 0))
      if (pool.hp < pool.maxHp || pool.sp < pool.maxSp) allFull = false
    }
    if (allFull) break
    tickAt += tuning.sitRegenTickMs
  }
  for (const pool of pools) {
    if (pool.hp !== pool.character.hp || pool.sp !== pool.character.sp) putCharacter(run.draft, { ...pool.character, hp: pool.hp, sp: pool.sp })
  }
  return tickAt
}

/** No rest is longer than this many ticks: only a guard against a rest that would never end. */
const REST_TICKS_MAX = 100_000

/**
 * `finishRest` for a party with a member who gets nothing in a pool that is not full: Berserk and what follows it, Fury
 * and Asura Strike stop recovery (`regenBasisPoints`). That pool is not waited for, and the state may end during the
 * rest and the pool come back from then on, so this rest is worked out tick by tick with the code of a watched one.
 */
function finishBlockedRest(run: Run, party: Party, sinceMs: number, firstTickAt: number): number {
  let tickAt = firstTickAt
  for (let n = 0; n < REST_TICKS_MAX; n++) {
    // As in `doNext`: a status that ticks or ends comes before the rest tick of the same moment.
    const statusAt = nextPartyStatusAt(party, run.draft.state)
    if (statusAt <= tickAt) {
      tickPartyStatuses(run, { party, dueAt: statusAt, events: null }, statusAt)
      continue
    }
    if (restMembers(run, party, null, tickAt, restTickNumber(sinceMs, tickAt)).allFull) break
    tickAt += tuning.sitRegenTickMs
  }
  return tickAt
}

/** Rule 0: what the fight in progress already counts as the party goes unwatched, for the tally. */
function noteFightStart(run: Run, partyRun: PartyRun): void {
  const background = partyRun.background
  const enc = partyRun.party.encounter
  if (background === undefined || background.tally === null || enc === null) return
  const exp: Record<CharacterId, ExpPair> = {}
  for (const id of partyRun.party.members) {
    const character = run.draft.state.characters[id]
    if (character !== undefined) exp[id] = { base: totalExp(character, 'base', run.data), job: totalExp(character, 'job', run.data) }
  }
  background.fight = {
    exp,
    deadMonsters: new Set(enc.monsters.filter((monster) => monster.hp <= 0).map((monster) => monster.id)),
    downMembers: new Set(enc.players.filter((player) => player.hp <= 0).map((player) => player.id))
  }
}

/** Rule 0: the fight finished blow by blow is in the tally (exp gained, monsters killed, members who died in it). */
function noteFightEnd(run: Run, partyRun: PartyRun, enc: NonNullable<Party['encounter']>): void {
  const background = partyRun.background
  const fight = background?.fight
  const tally = background?.tally
  if (background === undefined || fight === undefined || fight === null || tally === undefined || tally === null) return
  for (const [id, before] of Object.entries(fight.exp)) {
    const character = run.draft.state.characters[id]
    if (character === undefined) continue
    const base = totalExp(character, 'base', run.data) - before.base
    const job = totalExp(character, 'job', run.data) - before.job
    if (base === 0 && job === 0) continue
    const held = tally.exp[id] ?? { base: 0, job: 0 }
    tally.exp[id] = { base: held.base + base, job: held.job + job }
  }
  for (const monster of enc.monsters) {
    if (monster.hp > 0 || fight.deadMonsters.has(monster.id) || monster.mobId === null) continue
    tally.kills[monster.mobId] = (tally.kills[monster.mobId] ?? 0) + 1
  }
  for (const player of enc.players) if (player.hp <= 0 && !fight.downMembers.has(player.id)) tally.deaths++
  background.fight = null
}

// The chunk

function someoneOutOfStock(run: Run, party: Party): boolean {
  return party.members.some((id) => {
    const member = run.draft.state.characters[id]
    return member !== undefined && member.hp > 0 && outOfStock(member).length > 0
  })
}

/** Begins a chunk at `startMs`, measuring first when there are no rates or stale ones old enough, and draws its wipe. */
function startChunk(run: Run, partyRun: PartyRun, startMs: number): void {
  const party = partyRun.party
  if (party.targetMap === null) {
    party.activity = { kind: 'idle' }
    if (party.background !== undefined) party.background = { ...party.background, chunk: null }
    return
  }
  if (someoneOutOfStock(run, party)) {
    // The bag is filled again in town: the next one draws its own length.
    if (party.background !== undefined) party.background = { ...lifeEnded(run, party, false, startMs), chunk: null, bagScale: null }
    goToTown(run, partyRun, startMs, 'restock')
    const tally = partyRun.background?.tally ?? null
    if (tally !== null) tally.townTrips++
    return
  }
  // Owner 2026-12-11: a chunk start is the party's next fight start by rates: a member whose mercenary died (or whose
  // renewal could not be paid) and who has an `autoRenew` order hires one now, the fee from the purse, as at a
  // watched fight start (`hireAtFightStart`, engine/party-step.ts).
  let hired = false
  for (const id of party.members) if (hireAtFightStart(run.draft, run.data, id, startMs, partyRun.events)) hired = true
  if (hired) run.world.upkeepChanged?.()
  // Item 307: samples that ended at their 60th kill (a save from before whole cycles, or one an old version played in
  // between) pay a party that uses much SP far too much and saw none of its wipes. The rates and the evidence of them
  // are thrown away, as after a command, also when only the evidence is left (the party was watched when it saved).
  if (backgroundOf(party).wipeEvidence.wholeCycles !== true) party.background = backgroundOf(withoutRates(party))
  let bg = backgroundOf(party)
  if (bg.rates === null || ratesEnded(bg, bg.rates, startMs) || lacksHomunculusExp(run, party, bg.rates) || lacksMercenaryEvidence(run, party, bg.rates)) {
    const rates = measureNext(run.draft.state, run.data, party, startMs, bg.wipeEvidence.runOuts === 0 ? tuning.measureFirstRunOuts : tuning.measureRunOuts)
    const evidence = bg.wipeEvidence
    bg = {
      ...bg,
      rates,
      stale: false,
      measures: bg.measures + 1,
      anchorMs: bg.anchorMs ?? startMs,
      // A stretch's own deaths and wipes happen as they were seen (item 307): none is drawn, so none is pooled.
      wipeEvidence: rates.stretch !== undefined ? evidence : {
        sampledFightMs: evidence.sampledFightMs + rates.fightMs,
        wipes: evidence.wipes + rates.wipes,
        runOuts: evidence.runOuts + rates.runOuts,
        runOutWipes: evidence.runOutWipes + rates.runOutWipes,
        wholeCycles: true
      },
      ...pooledHomunculusEvidence(bg, rates),
      ...pooledMercenaryEvidence(bg, rates)
    }
    // Review of the F3 fix: a homunculus out now that the new sample still has no rate for gets 0, so that these
    // rates are measured once for it, never at every chunk (`lacksHomunculusExp`).
    let filled = withHomunculusEntries(run, party, rates)
    if (filled.stretch !== undefined) {
      // Item 307: a life begins when everybody stands at full HP and SP, and goes on from stretch to stretch.
      const before = partyRun.party.background?.rates?.stretch
      const life = allFull(run, party) ? emptyLife() : before?.life
      const seen = before?.seen
      filled = { ...filled, stretch: { ...filled.stretch, ...(life === undefined ? {} : { life }), ...(seen === undefined ? {} : { seen }) } }
    }
    if (filled !== rates) bg = { ...bg, rates: filled }
  }
  let rates = bg.rates
  if (rates === null) return
  if (rates.stretch?.whole !== undefined && (startMs >= rates.stretch.untilMs || allFull(run, party))) {
    // Item 307: the next life begins.
    rates = { ...rates, stretch: nextLife(rates.stretch, startMs, createRng(backgroundSeed(bg.seed, party.id, startMs, SEED_PURPOSE.life)).next()) }
    bg = { ...bg, rates }
  }
  // The bag's scale is drawn once per bag: a trip or a wipe (the bag filled again) clears it, and the next chunk draws
  // a new one. Everything else keeps it, as the party carries the same partly used bag: a stale re-measure, the rates
  // dropped after a command (`withoutRates`), a party that was watched for a while (`leaveBackground`). Review L7: a
  // new draw in the middle of a bag made parties changed often use more items (rates.ts, `withoutRates`).
  if (rates.stretch !== undefined) bg = { ...bg, bagScale: null }
  else if ((bg.bagScale ?? null) === null) {
    const scale = drawBagScale(rates, createRng(backgroundSeed(bg.seed, party.id, startMs, SEED_PURPOSE.bag)).next())
    if (scale !== null) bg = { ...bg, bagScale: scale }
  }
  let endMs = chunkEnd(run.draft.state, run.data, party, bg, rates, startMs)
  const u = createRng(backgroundSeed(bg.seed, party.id, startMs, SEED_PURPOSE.wipe)).next()
  let wipeAtMs = rates.stretch === undefined ? drawWipe(bg, rates, startMs, endMs, u) : rates.stretch.wipe && endMs >= rates.stretch.untilMs ? endMs : null
  if (wipeAtMs !== null) endMs = wipeAtMs
  // Final review F3: a homunculus may die in the chunk; the chunk then ends there (a wipe drawn after it is dropped).
  const homRng = bg.homunculusEvidence === undefined ? null : createRng(backgroundSeed(bg.seed, party.id, startMs, SEED_PURPOSE.homunculusDeath))
  const homunculusDeath = homRng === null ? null : drawHomunculusDeath(run.draft.state, party, bg, startMs, endMs, () => homRng.next())
  if (homunculusDeath !== null && homunculusDeath.atMs < endMs) {
    endMs = homunculusDeath.atMs
    wipeAtMs = null
  }
  // Owner 2026-12-11: a mercenary may die in the chunk; the chunk then ends there (a wipe or a homunculus death drawn
  // after it is dropped; one at the same moment stays).
  const mercRng = bg.mercenaryEvidence === undefined ? null : createRng(backgroundSeed(bg.seed, party.id, startMs, SEED_PURPOSE.mercenaryDeath))
  const mercenaryDeath = mercRng === null ? null : drawMercenaryDeath(run.draft.state, party, bg, startMs, endMs, () => mercRng.next())
  if (mercenaryDeath !== null && mercenaryDeath.atMs < endMs) {
    endMs = mercenaryDeath.atMs
    wipeAtMs = null
  }
  const homKept = homunculusDeath !== null && homunculusDeath.atMs === endMs ? homunculusDeath : null
  party.background = {
    ...bg,
    chunk: { startMs, endMs, paidToMs: startMs, wipeAtMs, ...(homKept === null ? {} : { homunculusDeath: homKept }), ...(mercenaryDeath === null ? {} : { mercenaryDeath }) }
  }
}

/** The rates with their stretch over at `atMs` at the latest (those of whole lives are as they were). */
function cutStretch(rates: PartyRates | null, atMs: number): PartyRates | null {
  if (rates === null || rates.stretch === undefined || rates.stretch.whole !== undefined) return rates
  return { ...rates, stretch: { ...rates.stretch, untilMs: Math.min(rates.stretch.untilMs, atMs) } }
}

/** Every member stands at full HP and SP. */
function allFull(run: Run, party: Party): boolean {
  return party.members.every((id) => {
    const member = run.draft.state.characters[id]
    if (member === undefined) return true
    const { maxHp, maxSp } = playerFighter(member, run.draft.state, run.data)
    return member.hp >= maxHp && member.sp >= maxSp
  })
}

/**
 * Item 307: the party is refilled at `atMs` (a wipe, or a trip to town). When it is measured in stretches and its whole
 * life since the last time it was full is known, that life is noted; once enough of them are, it is paid at their mean
 * from now on, life after life (`RateStretch.whole`). Its background record then, or as it was.
 */
function lifeEnded(run: Run, party: Party, wiped: boolean, atMs: number): PartyBackground {
  const bg = backgroundOf(party)
  const stretch = bg.rates?.stretch
  const life = stretch?.life
  if (bg.rates === null || stretch === undefined || life === undefined || !(life.onMapMs >= 1)) return bg
  const lost: SeenLives['lost'] = {}
  for (const id of party.members) {
    const member = run.draft.state.characters[id]
    if (member === undefined) continue
    const { maxHp, maxSp } = playerFighter(member, run.draft.state, run.data)
    lost[id] = { hp: Math.max(0, maxHp - member.hp), sp: Math.max(0, maxSp - member.sp) }
  }
  const seen = withLifeEnded(stretch.seen, life, wiped, lost)
  if (seen.sum.onMapMs >= tuning.stretchLivesMs || seen.lives.length >= MAX_LIVES) return { ...bg, rates: ratesOfLives(seen, bg.rates, atMs), stale: false }
  // The next stretch begins with the next life.
  const { life: _ended, ...kept } = stretch
  return { ...bg, rates: { ...bg.rates, stretch: { ...kept, seen, untilMs: Math.min(stretch.untilMs, atMs) } } }
}

/** The rates no longer hold at `atMs`: their stretch is over (item 307, not of whole lives), or they are stale and were used long enough. */
function ratesEnded(bg: PartyBackground, rates: PartyRates, atMs: number): boolean {
  if (rates.stretch !== undefined && rates.stretch.whole === undefined) return atMs >= rates.stretch.untilMs
  return bg.stale && atMs >= rates.measuredAtMs + reuseWindowMs(bg, rates)
}

/**
 * Item 307: the HP and SP a member of a party measured in stretches uses up as it is paid: `hp` and `sp` are what it
 * gains (below 0: loses). It stays alive on 1 HP at least: who dies in a stretch is down at its end (`finishChunk`).
 */
function withPoolChange(member: Character, hp: number, sp: number, state: GameState, data: GameData): Character {
  if (hp === 0 && sp === 0) return member
  const max = hp > 0 || sp > 0 ? playerFighter(member, state, data) : { maxHp: Infinity, maxSp: Infinity }
  const nowHp = hp > 0 ? Math.max(member.hp, Math.min(max.maxHp, member.hp + hp)) : Math.max(1, member.hp + hp)
  const nowSp = sp > 0 ? Math.max(member.sp, Math.min(max.maxSp, member.sp + sp)) : Math.max(0, member.sp + sp)
  return { ...member, hp: nowHp, sp: nowSp }
}

/**
 * Final review F3: a standing member's homunculus is out but the rates have no exp for it (it was down all through
 * their sample and has stood up in town since, or the rates come from a save made before homunculus exp was
 * measured): they are measured again, so it is paid from then on.
 */
function lacksHomunculusExp(run: Run, party: Party, rates: NonNullable<PartyBackground['rates']>): boolean {
  return party.members.some((id) => {
    const member = run.draft.state.characters[id]
    return member !== undefined && member.hp > 0 && member.homunculus?.alive === true && rates.homunculusExpPerHour?.[id] === undefined
  })
}

/**
 * Owner 2026-12-11: the rates are measured again at once when a standing member has a mercenary out but they were
 * measured with none out at all (it was hired since, or they come from a save made before mercenaries died by rates),
 * so that it fights in them and can die; or when they were measured with its mercenary out and it is gone. A sample
 * with a mercenary out at its start always holds `mercenarySample`.
 */
function lacksMercenaryEvidence(run: Run, party: Party, rates: NonNullable<PartyBackground['rates']>): boolean {
  return party.members.some((id) => {
    const member = run.draft.state.characters[id]
    if (member === undefined || member.hp <= 0) return false
    const mercenary = member.mercenary ?? null
    const out = mercenary !== null
    // Measured with no mercenary out at all, and one is out now.
    if (out && rates.mercenarySample === undefined) return true
    // This member's mercenary was hired after the measurement (at a chunk start, or by its upkeep after a wait), with
    // no evidence of its own in the rates. One hired before it and still without an entry was out of the sample (its
    // owner was down then): it waits for the next measurement, so this cannot measure again and again.
    if (out && rates.mercenarySample?.[id] === undefined && mercenary.contractEndsAtMs - MERCENARY_CONTRACT_MS > rates.measuredAtMs) return true
    // Measured with this member's mercenary out, and it is gone (it died with no `autoRenew` order, or a renewal could
    // not be paid): the party fights without it from now, as a watched one does, not after the stale wait.
    return !out && rates.mercenarySample?.[id] !== undefined
  })
}

/** Owner 2026-12-11: the background's mercenary evidence with a new sample's added (nothing when it has none). */
function pooledMercenaryEvidence(bg: PartyBackground, rates: NonNullable<PartyBackground['rates']>): Pick<PartyBackground, 'mercenaryEvidence'> {
  const sample = rates.mercenarySample
  if (sample === undefined || Object.keys(sample).length === 0) return bg.mercenaryEvidence === undefined ? {} : { mercenaryEvidence: bg.mercenaryEvidence }
  const pooled = { ...(bg.mercenaryEvidence ?? {}) }
  for (const [id, seen] of Object.entries(sample)) {
    const held = pooled[id] ?? { outMs: 0, deaths: 0 }
    pooled[id] = { outMs: Math.min(Number.MAX_SAFE_INTEGER, held.outMs + seen.outMs), deaths: Math.min(tuning.maxCountPerHour, held.deaths + seen.deaths) }
  }
  return { mercenaryEvidence: pooled }
}

/**
 * Owner 2026-12-11: the mercenary of `ownerId` dies by rates at `atMs`, as one dying in a watched fight does
 * (`onMercenaryDied`: loyalty with its guild −1, it leaves; an `autoRenew` order stays for the next fight start).
 * True when it died (it was out).
 */
function mercenaryDiesByRates(run: Run, partyRun: PartyRun, ownerId: CharacterId, atMs: number): boolean {
  const owner = run.draft.state.characters[ownerId]
  if (owner === undefined || (owner.mercenary ?? null) === null) return false
  const left = onMercenaryDied(run.draft, run.data, ownerId, atMs)
  if (left !== null) partyRun.events?.push(left)
  run.world.upkeepChanged?.()
  return true
}

/** `rates` with a 0 homunculus exp for every member that `lacksHomunculusExp` would measure again for (the same object when none). */
function withHomunculusEntries(run: Run, party: Party, rates: NonNullable<PartyBackground['rates']>): NonNullable<PartyBackground['rates']> {
  let entries: Record<CharacterId, number> | null = null
  for (const id of party.members) {
    const member = run.draft.state.characters[id]
    if (member === undefined || member.hp <= 0 || member.homunculus?.alive !== true || rates.homunculusExpPerHour?.[id] !== undefined) continue
    entries ??= { ...(rates.homunculusExpPerHour ?? {}) }
    entries[id] = 0
  }
  return entries === null ? rates : { ...rates, homunculusExpPerHour: entries }
}

/** Final review F3: the background's homunculus evidence with a new sample's added (nothing when it has none). */
function pooledHomunculusEvidence(bg: PartyBackground, rates: NonNullable<PartyBackground['rates']>): Pick<PartyBackground, 'homunculusEvidence'> {
  const sample = rates.homunculusSample
  if (sample === undefined || Object.keys(sample).length === 0) return {}
  const pooled = { ...(bg.homunculusEvidence ?? {}) }
  for (const [id, seen] of Object.entries(sample)) {
    const held = pooled[id] ?? { outMs: 0, deaths: 0 }
    // Within the bounds of the save's shape check (background/shape.ts).
    pooled[id] = { outMs: Math.min(Number.MAX_SAFE_INTEGER, held.outMs + seen.outMs), deaths: Math.min(tuning.maxCountPerHour, held.deaths + seen.deaths) }
  }
  return { homunculusEvidence: pooled }
}

/**
 * Final review F3: the homunculus of `ownerId` dies by rates at `atMs`, as one dying in a watched fight does
 * (`companionDied`, companions/combatant.ts): its hunger ticks due up to then are worked out first, and it is down
 * (no HP) until its owner's next town service. True when it died (it was out).
 */
function homunculusDiesByRates(run: Run, ownerId: CharacterId, atMs: number): boolean {
  const upkeep: UpkeepRun = { draft: run.draft, data: run.data, toMs: atMs, events: null }
  const actor = homunculusActor(ownerId)
  for (let guard = 0; guard < tuning.maxUpkeepEventsPerCall; guard++) {
    const due = actor.dueAt(upkeep)
    if (!(due <= atMs)) break
    actor.step(upkeep, due)
  }
  const owner = run.draft.state.characters[ownerId]
  const h = owner?.homunculus ?? null
  if (owner === undefined || h === null || !h.alive) return false
  putCharacter(run.draft, { ...owner, homunculus: { ...h, alive: false, hp: 0 } })
  return true
}

/** Exp of one track gained from `before` to `after` (levels counted; below 0 for a loss). */
function expGained(before: Character, after: Character, kind: 'base' | 'job', data: GameData): number {
  const levelBefore = kind === 'base' ? before.baseLevel : before.jobLevel
  const levelAfter = kind === 'base' ? after.baseLevel : after.jobLevel
  const barBefore = kind === 'base' ? before.baseExp : before.jobExp
  const barAfter = kind === 'base' ? after.baseExp : after.jobExp
  if (levelBefore === levelAfter) return barAfter - barBefore
  const table = data.expTable(after.job, kind)?.exp ?? []
  let sum = barAfter - barBefore
  for (let level = levelBefore; level < levelAfter; level++) sum += table[level - 1] ?? 0
  return sum
}

/** All the exp of one track a character has gathered. */
function totalExp(character: Character, kind: 'base' | 'job', data: GameData): number {
  const table = data.expTable(character.job, kind)?.exp ?? []
  const level = kind === 'base' ? character.baseLevel : character.jobLevel
  let sum = kind === 'base' ? character.baseExp : character.jobExp
  for (let below = 1; below < level; below++) sum += table[below - 1] ?? 0
  return sum
}

/**
 * Pays the open chunk from where it was paid to up to `atMs` (not past its end): exp to each living member in the
 * party's order (gains through `giveExp`, so a level up runs the build plan; losses straight off the bar, never below
 * 0), items used out of what the living carry (never below 0), kills into the kills to roll. A member who is down
 * gets nothing and uses nothing. The tally counts what was really gained and taken (a level 99 member gains no base
 * exp, a loss stops at 0).
 */
function payTo(run: Run, partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  const bg = backgroundOf(party)
  const chunk = bg.chunk
  const rates = bg.rates
  if (chunk === null || rates === null) return
  const to = Math.min(atMs, chunk.endMs)
  const from = chunk.paidToMs
  if (!(to > from)) return
  const start = chunk.startMs
  const tally = partyRun.background?.tally ?? null
  const delta = (carry: number, perHour: number): number => paidAt(carry, perHour, start, to) - paidAt(carry, perHour, start, from) + 0
  const draft = run.draft

  // Item 307: before the exp, whose level up fills HP and SP (it only comes at the chunk's end).
  for (const [id, pools] of Object.entries(rates.stretch?.poolsPerHour ?? {})) {
    const member = draft.state.characters[id]
    if (member !== undefined && member.hp > 0) putCharacter(draft, withPoolChange(member, delta(0, pools.hp), delta(0, pools.sp), draft.state, run.data))
  }

  for (const id of party.members) {
    const rate = rates.expPerHour[id]
    if (rate === undefined) continue
    const before = draft.state.characters[id]
    if (before === undefined || before.hp <= 0) continue
    const carry = bg.carry.exp[id] ?? { base: 0, job: 0 }
    const base = delta(carry.base, rate.base)
    const job = delta(carry.job, rate.job)
    if (base === 0 && job === 0) continue
    if (base > 0 || job > 0) giveExp(draft, run.data, id, Math.max(base, 0), Math.max(job, 0), to, partyRun.events)
    if (base < 0 || job < 0) {
      const member = draft.state.characters[id]
      if (member !== undefined) {
        putCharacter(draft, { ...member, baseExp: Math.max(0, member.baseExp + Math.min(base, 0)), jobExp: Math.max(0, member.jobExp + Math.min(job, 0)) })
      }
    }
    if (tally !== null) {
      const after = draft.state.characters[id] ?? before
      const gainedBase = expGained(before, after, 'base', run.data)
      const gainedJob = expGained(before, after, 'job', run.data)
      if (gainedBase !== 0 || gainedJob !== 0) {
        const held = tally.exp[id] ?? { base: 0, job: 0 }
        tally.exp[id] = { base: held.base + gainedBase, job: held.job + gainedJob }
      }
    }
  }

  // Final review F3: each homunculus its exp, as `payHomunculusExp` gives it in a watched fight: none to one that is
  // down or whose owner is down. A level up rolls from the party's own random source at this moment; it only comes
  // at a chunk's end (`chunkEnd`), so it does not depend on how the time is cut into calls.
  const homRates = rates.homunculusExpPerHour
  if (homRates !== undefined) {
    let rng: Rng | null = null
    for (const id of party.members) {
      const rate = homRates[id]
      if (rate === undefined) continue
      const owner = draft.state.characters[id]
      const h = owner?.homunculus ?? null
      if (owner === undefined || owner.hp <= 0 || h === null || !h.alive) continue
      const exp = delta(bg.carry.homunculusExp?.[id] ?? 0, rate)
      if (exp <= 0) continue
      rng ??= createRng(backgroundSeed(bg.seed, party.id, to, SEED_PURPOSE.homunculus))
      const grown = gainHomunculusExp(h, exp, run.data, rng).homunculus
      putCharacter(draft, { ...owner, homunculus: grown })
      if (tally !== null && h.level < HOMUNCULUS_MAX_LEVEL) {
        const own = (tally.homunculusExp ??= {})
        // Reaching the top level drops what is left over (gainHomunculusExp): only what was used up to it counts.
        own[id] = (own[id] ?? 0) + (grown.level >= HOMUNCULUS_MAX_LEVEL ? expToTop(h, run.data) : exp)
        if (grown.level > h.level) {
          const levels = (tally.homunculusLevels ??= {})
          levels[id] = (levels[id] ?? 0) + (grown.level - h.level)
        }
      }
    }
  }

  for (const [id, items] of Object.entries(rates.usedPerHour)) {
    const member = draft.state.characters[id]
    if (member === undefined || member.hp <= 0) continue
    let carried: Record<number, number> | null = null
    for (const [key, rate] of Object.entries(items)) {
      const itemId = Number(key)
      const due = delta(bg.carry.used[id]?.[itemId] ?? 0, rate / bagScaleOf(bg))
      if (due <= 0) continue
      carried ??= { ...member.carried }
      const taken = Math.min(due, carried[itemId] ?? 0)
      const left = (carried[itemId] ?? 0) - taken
      if (left > 0) carried[itemId] = left
      else delete carried[itemId]
      if (tally !== null && taken > 0) {
        const own = (tally.used[id] ??= {})
        own[itemId] = (own[itemId] ?? 0) + taken
      }
    }
    if (carried !== null) putCharacter(draft, { ...member, carried })
  }

  let unrolled: Record<number, number> | null = null
  for (const [key, rate] of Object.entries(rates.killsPerHour)) {
    const mobId = Number(key)
    const killed = delta(bg.carry.kills[mobId] ?? 0, rate)
    if (killed <= 0) continue
    unrolled ??= { ...bg.unrolledKills }
    unrolled[mobId] = (unrolled[mobId] ?? 0) + killed
    if (tally !== null) tally.kills[mobId] = (tally.kills[mobId] ?? 0) + killed
  }
  if (tally !== null) tally.deaths += delta(bg.carry.deaths, rates.deathsPerHour)

  party.background = { ...bg, unrolledKills: unrolled ?? bg.unrolledKills, chunk: { ...chunk, paidToMs: to } }
}

/**
 * Closes the open chunk where it was paid to (`atMs`): the zeny it owes is paid (never below 0 in the purse), and
 * the fractions left go into the carry.
 */
function closeChunk(run: Run, partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  const bg = backgroundOf(party)
  const chunk = bg.chunk
  const rates = bg.rates
  if (chunk === null || rates === null) return
  const carry = carryAt(bg.carry, rates, chunk, atMs, bagScaleOf(bg))
  const owed = carry.zeny
  let paid = Math.trunc(owed) + 0
  if (paid < 0) {
    paid = -Math.min(-paid, Math.max(0, run.draft.state.account.zeny))
    if (paid < 0) takeZeny(run.draft, -paid)
  } else if (paid > 0) giveZeny(run.draft, paid)
  const tally = partyRun.background?.tally ?? null
  if (tally !== null) tally.zeny += paid
  party.background = { ...bg, chunk: null, carry: { ...carry, zeny: owed - Math.trunc(owed) + 0 } }
}

/** Pays already-earned shared rewards before a party is removed. No time or fight is advanced. */
export function settlePartyRewards(draft: Draft, data: GameData, party: Party, tally?: Tally): Party {
  if (party.background === undefined) return party
  const run: Run = { draft, data, rng: createRng(draft.state.rngState), world: worldOver(draft, data) }
  const partyRun: PartyRun = { party: { ...party }, dueAt: draft.state.clockMs, events: null, ...(tally ? { background: { out: null, tally, fight: null } } : {}) }
  const bg = party.background
  if (bg.chunk !== null && bg.rates !== null) {
    closeChunk(run, partyRun, bg.chunk.paidToMs)
  } else {
    // Commands in older builds closed chunks through withoutRates, retaining their unpaid zeny in carry.
    const owed = bg.carry.zeny
    const whole = Math.trunc(owed)
    if (whole > 0) giveZeny(draft, whole)
    else if (whole < 0) takeZeny(draft, Math.min(-whole, Math.max(0, draft.state.account.zeny)))
    partyRun.party.background = { ...bg, carry: { ...bg.carry, zeny: owed - whole } }
  }
  rollKills(run, partyRun, draft.state.clockMs, SEED_PURPOSE.dropsOnLeaving)
  return partyRun.party
}

/** The exp a homunculus still needs to reach the top level (`HOMUNCULUS_MAX_LEVEL`) from where it stands. */
function expToTop(h: { level: number; exp: number }, data: GameData): number {
  const table = data.homunculus.expTable.exp
  let need = -h.exp
  for (let level = h.level; level < HOMUNCULUS_MAX_LEVEL; level++) need += table[level - 1] ?? 0
  return Math.max(0, need)
}

/** The open chunk has come to its end: it is paid, and what ended it is acted on (rule 5). */
function finishChunk(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  const before = backgroundOf(party)
  const chunk = before.chunk
  const rates = before.rates
  if (chunk === null || rates === null) return
  const endMs = chunk.endMs
  const levels = party.members.map((id) => {
    const member = run.draft.state.characters[id]
    return member === undefined ? '' : `${member.baseLevel}/${member.jobLevel}/${member.homunculus?.level ?? ''}`
  })
  payTo(run, partyRun, endMs)
  closeChunk(run, partyRun, endMs)
  rollKills(run, partyRun, endMs, SEED_PURPOSE.drops)

  const state = run.draft.state
  const levelled = party.members.some((id, index) => {
    const member = state.characters[id]
    return member !== undefined && `${member.baseLevel}/${member.jobLevel}/${member.homunculus?.level ?? ''}` !== levels[index]
  })
  // An item without a restock rule that ran out in this chunk: the rates counted on it, so they are stale now.
  const ranOutUnlisted = Object.entries(rates.usedPerHour).some(([id, items]) => {
    const member = state.characters[id]
    if (member === undefined) return false
    return Object.entries(items).some(([key, rate]) => {
      const itemId = Number(key)
      if (member.restock.some((rule) => rule.itemId === itemId)) return false
      return (member.carried[itemId] ?? 0) <= 0 && paidAt(before.carry.used[id]?.[itemId] ?? 0, rate / bagScaleOf(before), chunk.startMs, endMs) > 0
    })
  })
  // A member down stands up when the sample says it did (at the sample's first rest, or in town): full HP and SP,
  // as the rest or the town gives it, without the statuses death ended.
  let stood = false
  if (rates.standsAfterMs !== null && endMs >= rates.measuredAtMs + rates.standsAfterMs) {
    for (const id of party.members) {
      const member = state.characters[id]
      if (member === undefined || member.hp > 0) continue
      const sober: Character = { ...member, statuses: {} }
      putCharacter(run.draft, withFullHpSp(sober, playerFighter(sober, run.draft.state, run.data)))
      stood = true
    }
  }
  const death = chunk.homunculusDeath
  // Review of the F3 fix: the party fights weaker without its homunculus, as a watched one loses its damage: the
  // rates measured with it are stale from then on.
  const homunculusDied = death !== undefined && death.atMs === endMs && homunculusDiesByRates(run, death.ownerId, endMs)
  // Owner 2026-12-11: likewise a mercenary that dies by rates; the rates are stale only when it is not hired again at
  // the next chunk start (no `autoRenew` order): with one the party fights on as it was measured.
  const mercDeath = chunk.mercenaryDeath
  const mercenaryDied = mercDeath !== undefined && mercDeath.atMs === endMs && mercenaryDiesByRates(run, partyRun, mercDeath.ownerId, endMs)
  const mercenaryGone = mercenaryDied && run.draft.state.characters[mercDeath.ownerId]?.mercenaryOrder?.autoRenew !== true
  const stretch = rates.stretch
  // The fight a stretch's wipe came in may use up the bag as well, a moment before by rates: it is the wipe that counts.
  const wipeNear = stretch?.wipe === true && (stretch.whole === undefined || (stretch.untilMs - endMs) * 10 < stretch.whole.ms)
  const wiped = (chunk.wipeAtMs !== null && endMs === chunk.wipeAtMs) || (wipeNear && someoneOutOfStock(run, party))
  if (stretch !== undefined && endMs >= stretch.untilMs) {
    // The end of a stretch: who died in it is down, the others go on with the statuses they had.
    for (const id of party.members) {
      const member = state.characters[id]
      if (member === undefined || member.hp <= 0) continue
      putCharacter(run.draft, stretch.downs.includes(id) ? { ...member, hp: 0, statuses: {} } : { ...member, statuses: stretch.statuses[id] ?? {} })
    }
  }
  // Item 307: the fighting before a wipe was without one as well, so it can end the streak first, as in a watched party.
  countWipeFreeFight(party, Math.round((endMs - chunk.startMs) * rates.fightShare))
  if (stretch?.life !== undefined) {
    party.background = { ...backgroundOf(party), rates: { ...rates, stretch: { ...stretch, life: withTimePaid(stretch.life, rates, endMs - chunk.startMs) } } }
  }
  // The party of the stretch is not the party of now: the next one is measured at once.
  if (stretch !== undefined && (ranOutUnlisted || stood || homunculusDied || mercenaryGone)) {
    party.background = { ...backgroundOf(party), rates: cutStretch(backgroundOf(party).rates, endMs) }
  }
  party.background = { ...backgroundOf(party), stale: before.stale || levelled || ranOutUnlisted || stood || homunculusDied || mercenaryGone }

  // The chunk's `backgroundProgress` event comes once what ended it was acted on, so it holds the wipe's deaths or
  // the trip to town it led to (stage 4 Task 7).
  if (wiped || (stretch === undefined && someoneOutOfStock(run, party) && wipesAtRunOut(backgroundOf(party), endMs, party.id))) {
    // A wipe: every member is down, and the party is in its town at once (party/wipe.ts). Its exp cost is in the
    // rates already (the sample's wipes took it). The members it kills are counted as deaths in the tally here (stage
    // 4 Task 7); the rate's deaths leave out those of the sample's wipes (background/measure.ts), so none is counted twice.
    const tally = partyRun.background?.tally ?? null
    for (const id of party.members) {
      const member = run.draft.state.characters[id]
      if (member === undefined || member.hp <= 0) continue
      putCharacter(run.draft, { ...member, hp: 0 })
      if (tally !== null) tally.deaths++
    }
    // The town fills the bags again: the next one draws its own length.
    party.background = { ...lifeEnded(run, party, true, endMs), bagScale: null }
    wipeParty(partyRun, endMs)
  } else startChunk(run, partyRun, endMs)
  emitProgress(partyRun, endMs)
}

/**
 * A member has just run out of an item of its restock list (the chunk ended there). In a watched fight that is
 * when parties wipe: the fight it ran out in ends in a wipe with the chance the samples saw (`runOutWipes ÷
 * runOuts`), otherwise the party walks to town (startChunk). One draw of the party's own random source at that
 * moment.
 */
function wipesAtRunOut(bg: PartyBackground, atMs: number, partyId: PartyId): boolean {
  const { runOuts, runOutWipes } = bg.wipeEvidence
  if (!(runOuts > 0) || !(runOutWipes > 0)) return false
  return createRng(backgroundSeed(bg.seed, partyId, atMs, SEED_PURPOSE.runOut)).next() * runOuts < runOutWipes
}

/**
 * Rolls the drops of the kills not yet rolled and what was stolen, at `atMs`, with the party's own random source for that moment and
 * `purpose` (rates.ts). Monsters in id order, drop lines in the data's order. Each item goes into the shared storage
 * (equipment as pieces) and through the auto-sell rules, as a drop of a watched fight.
 */
function rollKills(run: Run, partyRun: PartyRun, atMs: number, purpose: number): void {
  const party = partyRun.party
  const bg = backgroundOf(party)
  const mobIds = Object.keys(bg.unrolledKills)
    .map(Number)
    .sort((a, b) => a - b)
  const stolen = bg.carry.stolen
  if (mobIds.length === 0 && stolen === undefined) return
  const rng = createRng(backgroundSeed(bg.seed, party.id, atMs, purpose))
  const tally = partyRun.background?.tally ?? null
  const settings = run.draft.state.settings
  const store = (mobId: number, itemId: number, amount: number, rare: boolean): void => {
    const pieces = storeItem(run.draft, run.data, itemId, amount)
    if (tally !== null) {
      tally.drops[itemId] = (tally.drops[itemId] ?? 0) + amount
      for (const piece of pieces) tally.pieces.push(piece)
    }
    if (rare) partyRun.events?.push({ kind: 'drop', atMs, partyId: party.id, mobId, itemId, amount, pieceId: pieces[0] ?? null })
    if (pieces.length > 0) return
    const sold = applyAutoSell(run.draft, run.data, itemId, atMs)
    if (sold !== null && tally !== null) tally.autoSoldZeny += sold.zeny
  }
  for (const mobId of mobIds) {
    const kills = Math.min(bg.unrolledKills[mobId] ?? 0, tuning.maxUnrolledKills)
    const mob = run.data.mob(mobId)
    if (mob === undefined || !(kills > 0)) continue
    for (const line of mob.drops) {
      const chance = dropChance(line.rate, mob, settings)
      const expected = kills * chance
      const amount = Math.floor(expected / 10_000) + (expected % 10_000 > 0 && rng.chance(expected % 10_000) ? 1 : 0)
      if (amount <= 0) continue
      store(mobId, line.itemId, amount, chance <= tuning.backgroundRareDropChance)
    }
  }
  // Repair after 0.3.0: what was stolen comes the same way, after the drops.
  for (const [key, items] of Object.entries(stolen ?? {})) {
    const mob = run.data.mob(Number(key))
    if (mob === undefined) continue
    for (const [id, expected] of Object.entries(items)) {
      const itemId = Number(id)
      if (!(expected > 0) || run.data.item(itemId) === undefined) continue
      const amount = Math.floor(expected) + (rng.next() < expected % 1 ? 1 : 0)
      if (amount <= 0) continue
      const chance = Math.max(0, ...mob.drops.filter((line) => line.itemId === itemId).map((line) => dropChance(line.rate, mob, settings)))
      store(mob.id, itemId, amount, chance <= tuning.backgroundRareDropChance)
    }
  }
  const { stolen: _stored, ...carry } = bg.carry
  party.background = { ...backgroundOf(party), carry, unrolledKills: {} }
}

/** A `backgroundProgress` event for what was paid since the last one, if anything was and they were asked for. */
function emitProgress(partyRun: PartyRun, atMs: number): void {
  const background = partyRun.background
  const tally = background?.tally ?? null
  if (background === undefined || tally === null) return
  if (!tallyIsEmpty(tally)) {
    partyRun.events?.push({
      kind: 'backgroundProgress',
      atMs,
      partyId: partyRun.party.id,
      fromMs: tally.fromMs,
      kills: tally.kills,
      exp: tally.exp,
      used: tally.used,
      deaths: tally.deaths,
      zeny: tally.zeny,
      drops: tally.drops,
      pieces: tally.pieces,
      autoSoldZeny: tally.autoSoldZeny,
      travelZeny: tally.travelZeny,
      townTrips: tally.townTrips,
      ...(tally.homunculusExp === undefined ? {} : { homunculusExp: tally.homunculusExp }),
      ...(tally.homunculusLevels === undefined ? {} : { homunculusLevels: tally.homunculusLevels })
    })
  }
  background.tally = emptyTally(atMs)
}

/**
 * Moves the summary events the party's own list collected to where its events go, in order. The trips it set out on
 * are not summary events; their Kafra fees go into the tally first (stage 4 Task 7), to be reported with the next
 * `backgroundProgress` event (every call ends with one when anything is owed, so none is lost).
 */
function flush(partyRun: PartyRun, fightZeny?: number): void {
  const own = partyRun.events
  const out = partyRun.background?.out ?? null
  if (own === null || own.length === 0) return
  const tally = partyRun.background?.tally ?? null
  if (tally !== null) for (const event of own) if (event.kind === 'travelStarted') tally.travelZeny += event.zeny
  let autoSold = 0
  let travelFees = 0
  if (tally !== null && fightZeny !== undefined) for (const event of own) {
    if (event.kind === 'drop') {
      tally.drops[event.itemId] = (tally.drops[event.itemId] ?? 0) + event.amount
      if (event.pieceId !== null) tally.pieces.push(event.pieceId)
    } else if (event.kind === 'autoSold') { tally.autoSoldZeny += event.zeny; autoSold += event.zeny }
    else if (event.kind === 'travelStarted') travelFees += event.zeny
  }
  // Trip fees paid in this step are already in `travelZeny`; leave them out of the fight's own zeny change.
  if (tally !== null && fightZeny !== undefined) tally.zeny += fightZeny - autoSold + travelFees
  if (out !== null) for (const event of own) if (BACKGROUND_SUMMARY_KINDS.has(event.kind) || event.kind === 'backgroundProgress') out.push(event)
  own.length = 0
}
