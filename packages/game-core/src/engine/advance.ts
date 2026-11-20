import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { openEncounter, startEncounter } from '../fight/encounter.ts'
import type { EncounterResult, GameEvent } from '../fight/events.ts'
import { nextActionAt } from '../fight/schedule.ts'
import { takeNextAction } from '../fight/step.ts'
import { deathPenalty, killExp } from '../rewards/exp.ts'
import { rollDrops } from '../rewards/drops.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter, GameState, Party, PartyId } from '../state/types.ts'
import { searchMs } from '../world/crowding.ts'
import { openDraft, putCharacter, putParty, storeItem } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import { giveExp } from './grant-exp.ts'
import { monsterFighters, pickEncounter } from './spawn.ts'

export type AdvanceOptions = {
  /**
   * False to return no events at all: for long runs (offline progress, the simulator) where nobody reads hours
   * of blows. The state that comes out is the same either way. Default true.
   */
  collectEvents?: boolean
}

/** One party that has something to do in this call: its own copy, changed in place and stored at the end. */
type PartyRun = {
  party: Party
  /** Game time of the next thing this party does: an action of its fight, or the start of its next fight. */
  dueAt: number
  /** Where its events go; null when nobody is listening to this party. */
  events: GameEvent[] | null
}

type Run = { draft: Draft; data: GameData; rng: Rng }

/**
 * Moves the whole game forward by `dtMs` of game time (whole milliseconds; a fraction is dropped, so a caller
 * with fractions keeps the remainder for its next call).
 *
 * It is a discrete-event simulation over all parties at once: again and again the single earliest thing due
 * anywhere - one blow of one fight, or the start of a party's next fight - is done, until nothing is due before
 * the new clock. Every time is a point in game time stored in the state, and the earliest-first order (ties: lower
 * party id, then lower fighter id) does not depend on where a call ends, so the random rolls are used in the
 * same order however the time is sliced: `advance(s, 3_600_000)` gives the same state as 3,600 calls of 1,000.
 *
 * The state given is not changed. The state returned shares every part that did not change: a character or a
 * party that did nothing is the very same object.
 *
 * `watch`: when given, only these parties report events. In stages 2 and 3 every party is still worked out blow
 * by blow; stage 4 works the others out by measured rates.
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

  const runs: PartyRun[] = []
  for (const id of Object.keys(state.parties).sort()) {
    const party = state.parties[id] as Party
    const dueAt = dueAtOf(party)
    if (dueAt > until) continue
    const listened = options.collectEvents !== false && (watch === undefined || watch.includes(id))
    const encounter = party.encounter === null ? null : openEncounter(party.encounter)
    runs.push({ party: { ...party, encounter }, dueAt, events: listened ? events : null })
  }
  if (runs.length === 0) return { state: { ...state, clockMs: until }, events }

  const run: Run = { draft: openDraft(state), data, rng: createRng(state.rngState) }
  for (;;) {
    // The earliest party; `runs` is in id order, so of several due at the same moment the lowest id goes first.
    let first: PartyRun | undefined
    for (const candidate of runs) {
      if (candidate.dueAt <= until && (first === undefined || candidate.dueAt < first.dueAt)) first = candidate
    }
    if (first === undefined) break
    doNext(run, first)
    first.dueAt = dueAtOf(first.party)
  }

  for (const done of runs) putParty(run.draft, done.party)
  run.draft.state.clockMs = until
  run.draft.state.rngState = run.rng.state()
  return { state: run.draft.state, events }
}

/** Game time of the next thing a party does; never, for a party that is not farming. */
function dueAtOf(party: Party): number {
  if (party.encounter !== null) return nextActionAt(party.encounter)
  if (party.activity.kind === 'fighting' && party.activity.nextEncounterAtMs !== null) return party.activity.nextEncounterAtMs
  return Infinity
}

function doNext(run: Run, partyRun: PartyRun): void {
  const enc = partyRun.party.encounter
  if (enc === null) {
    beginFight(run, partyRun)
    return
  }
  const result = takeNextAction(enc, run.rng, run.data, partyRun.events, partyRun.party.id)
  if (result !== 'ongoing') endFight(run, partyRun, enc, result)
}

/** The party has found a monster: the fight begins at the moment the search ended. */
function beginFight(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  const map = party.targetMap
  const atMs = party.activity.kind === 'fighting' ? party.activity.nextEncounterAtMs : null
  const players: Combatant[] = []
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character !== undefined && character.hp > 0) players.push(playerFighter(character, run.draft.state, run.data))
  }
  const monsters = map === null ? [] : monsterFighters(pickEncounter(map, run.rng, run.data), run.data)
  if (map === null || atMs === null || players.length === 0 || monsters.length === 0) {
    // Nobody to fight or nobody to fight with: the party stops until it is given a new map.
    party.activity = { kind: 'idle' }
    return
  }

  party.encounter = startEncounter(players, monsters, atMs, run.data)
  party.activity = { kind: 'fighting', nextEncounterAtMs: null }
  partyRun.events?.push({
    kind: 'encounterStart',
    atMs,
    partyId: party.id,
    map,
    monsters: monsters.map((monster) => ({ id: monster.id, mobId: monster.mobId as number }))
  })
}

/** The fight is over at `enc.nowMs`: rewards or penalty, then the party looks for the next monster. */
function endFight(run: Run, partyRun: PartyRun, enc: Encounter, result: Exclude<EncounterResult, 'ongoing'>): void {
  const party = partyRun.party
  const atMs = enc.nowMs
  if (result === 'playersWon') giveRewards(run, partyRun, enc, atMs)
  if (result === 'playersDead') takeDeathPenalty(run, partyRun, enc, atMs)
  partyRun.events?.push({ kind: 'encounterEnd', atMs, partyId: party.id, result })

  restoreAfterFight(run, party)

  party.encounter = null
  party.activity =
    party.targetMap === null ? { kind: 'idle' } : { kind: 'fighting', nextEncounterAtMs: atMs + searchMs(run.data, party.targetMap) }
}

/**
 * Exp and drops for every monster of a won fight, in the fight's monster order. The whole exp goes to the
 * party's one fighter (stage 4 Task 2 shares it by `enc.damageBy`); drops go to the shared storage.
 */
function giveRewards(run: Run, partyRun: PartyRun, enc: Encounter, atMs: number): void {
  const winner = enc.players[0]
  for (const monster of enc.monsters) {
    const mob = monster.mobId === null ? undefined : run.data.mob(monster.mobId)
    if (mob === undefined) continue
    const settings = run.draft.state.settings
    const exp = killExp(mob, settings)
    if (winner !== undefined) giveExp(run.draft, run.data, winner.id, exp.base, exp.job, atMs, partyRun.events)
    for (const drop of rollDrops(mob, settings, run.rng)) {
      const pieces = storeItem(run.draft, run.data, drop.itemId, drop.amount)
      partyRun.events?.push({
        kind: 'drop',
        atMs,
        partyId: partyRun.party.id,
        mobId: mob.id,
        itemId: drop.itemId,
        amount: drop.amount,
        pieceId: pieces[0] ?? null
      })
    }
  }
}

/** Every character that died in the fight loses exp as the reference's death penalty says. */
function takeDeathPenalty(run: Run, partyRun: PartyRun, enc: Encounter, atMs: number): void {
  for (const fighter of enc.players) {
    const character = run.draft.state.characters[fighter.id]
    if (fighter.hp > 0 || character === undefined) continue
    const after = deathPenalty(character, run.data)
    if (after === character) continue
    putCharacter(run.draft, after)
    partyRun.events?.push({
      kind: 'expLoss',
      atMs,
      characterId: character.id,
      base: character.baseExp - after.baseExp,
      job: character.jobExp - after.jobExp
    })
  }
}

/**
 * STAGE 2 ONLY - TO BE REPLACED IN STAGE 3. Every member is back at full HP and SP after each fight, whether it
 * was won, lost or timed out. The real rules have no healing between fights, so without this a character would
 * die of small wounds; stage 3 replaces this one function with the real thing: the HP and SP the fighters have
 * left in the encounter are written back to the characters, and potions, sitting and the trip to town heal.
 */
function restoreAfterFight(run: Run, party: Party): void {
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character === undefined) continue
    const full = playerFighter(character, run.draft.state, run.data)
    if (character.hp !== full.maxHp || character.sp !== full.maxSp) putCharacter(run.draft, withFullHpSp(character, full))
  }
}
