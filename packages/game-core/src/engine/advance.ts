import type { GameData } from '../data/game-data.ts'
import { openEncounter, startEncounter } from '../fight/encounter.ts'
import type { EncounterResult, GameEvent } from '../fight/events.ts'
import { nextActionAt } from '../fight/schedule.ts'
import { takeNextAction } from '../fight/step.ts'
import { deathPenalty, killExp } from '../rewards/exp.ts'
import { rollDrops } from '../rewards/drops.ts'
import { createRng } from '../rng.ts'
import { firstRestTickAt, regenBasisPoints, restGain, restTickNumber } from '../rules/rest.ts'
import { chooseAction, engageRangeCells } from '../rules/skill-rules.ts'
import type { Character, Combatant, Encounter, GameState, Party, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { openDraft, putCharacter, putParty, storeItem } from './draft.ts'
import { playerFighter, playerWeightState } from './fighter.ts'
import { worldOver } from './fight-world.ts'
import { giveExp } from './grant-exp.ts'
import type { PartyRun, Run } from './party-run.ts'
import { monsterFighters, pickEncounter } from './spawn.ts'
import { arrive, goToTown, lookForNextFight, serveInTown } from './trips.ts'
import { writeBackPlayers } from './write-back.ts'
import {nextPartyStatusAt,tickPartyStatuses} from './party-statuses.ts'
import {repairGear} from '../statuses/gear-break.ts'
import { finishJobChanges } from './command-job.ts'

export type AdvanceOptions = {
  /**
   * False to return no events at all: for long runs (offline progress, the simulator) where nobody reads hours
   * of blows. The state that comes out is the same either way. Default true.
   */
  collectEvents?: boolean
}

/**
 * Moves the whole game forward by `dtMs` of game time (whole milliseconds; a fraction is dropped, so a caller
 * with fractions keeps the remainder for its next call).
 *
 * It is a discrete-event simulation over all parties at once: again and again the single earliest thing due
 * anywhere - one action of one fight, the start of a party's next fight, one tick of a rest, an arrival, the end
 * of a town's service - is done, until
 * nothing is due before the new clock. Every time is a point in game time stored in the state, and the
 * earliest-first order (ties: lower party id, then lower fighter id) does not depend on where a call ends, so the
 * random rolls are used in the same order however the time is sliced: `advance(s, 3_600_000)` gives the same
 * state as 3,600 calls of 1,000.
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
    const dueAt = dueAtOf(party,state)
    if (dueAt > until) continue
    const listened = options.collectEvents !== false && (watch === undefined || watch.includes(id))
    const encounter = party.encounter === null ? null : openEncounter(party.encounter)
    runs.push({ party: { ...party, encounter }, dueAt, events: listened ? events : null })
  }
  // Job changes due by `until` end after the parties' turn: a waiting character is in no party (command-job.ts).
  const jobEvents = options.collectEvents !== false ? events : null
  if (runs.length === 0) return { state: finishJobChanges({ ...state, clockMs: until }, data, until, jobEvents), events }

  const draft = openDraft(state)
  const run: Run = { draft, data, rng: createRng(state.rngState), world: worldOver(draft, data) }
  for (;;) {
    // The earliest party; `runs` is in id order, so of several due at the same moment the lowest id goes first.
    let first: PartyRun | undefined
    for (const candidate of runs) {
      if (candidate.dueAt <= until && (first === undefined || candidate.dueAt < first.dueAt)) first = candidate
    }
    if (first === undefined) break
    doNext(run, first)
    first.dueAt = dueAtOf(first.party,run.draft.state)
  }

  for (const done of runs) putParty(run.draft, done.party)
  run.draft.state.clockMs = until
  run.draft.state.rngState = run.rng.state()
  return { state: finishJobChanges(run.draft.state, data, until, jobEvents), events }
}

/**
 * Game time of the next thing a party does; never, for a party that is idle or held. Every activity that ends by
 * itself carries its time in the state and has its line here.
 */
function dueAtOf(party: Party,state:GameState): number {
  if (party.encounter !== null) return nextActionAt(party.encounter)
  return Math.min(activityDueAt(party),nextPartyStatusAt(party,state))
}

function activityDueAt(party:Party):number {
  const activity = party.activity
  switch (activity.kind) {
    case 'fighting':
      return activity.nextEncounterAtMs ?? Infinity
    case 'resting':
      return activity.nextTickAtMs
    case 'travelling':
      return activity.arriveAtMs
    case 'restocking':
      return activity.doneAtMs
    default:
      return Infinity
  }
}

function doNext(run: Run, partyRun: PartyRun): void {
  const enc = partyRun.party.encounter
  if (enc === null) {
    if(nextPartyStatusAt(partyRun.party,run.draft.state)<=partyRun.dueAt){
      tickPartyStatuses(run,partyRun,partyRun.dueAt)
      return
    }
    const kind = partyRun.party.activity.kind
    if (kind === 'resting') restTick(run, partyRun)
    else if (kind === 'travelling') arrive(run, partyRun)
    else if (kind === 'restocking') serveInTown(run, partyRun)
    else beginFight(run, partyRun)
    return
  }
  const result = takeNextAction(enc, run.rng, run.data, partyRun.events, partyRun.party.id, run.world)
  if (result !== 'ongoing') endFight(run, partyRun, enc, result)
}

/** The character without the statuses that have run out by `atMs`; the very same object when none has. */
function withoutExpired(character: Character, atMs: number): Character {
  let left: Character['statuses'] | undefined
  for (const name in character.statuses) {
    if ((character.statuses[name]?.endsAtMs ?? Infinity) > atMs) continue
    left ??= { ...character.statuses }
    delete left[name]
  }
  return left === undefined ? character : { ...character, statuses: left }
}

/** The party has found a monster: the fight begins at the moment the search ended. */
function beginFight(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  const map = party.targetMap
  const atMs = party.activity.kind === 'fighting' ? party.activity.nextEncounterAtMs : null
  const players: Combatant[] = []
  for (const id of party.members) {
    const known = run.draft.state.characters[id]
    if (known === undefined || known.hp <= 0) continue
    const character = atMs === null ? known : withoutExpired(known, atMs)
    if (character !== known) putCharacter(run.draft, character)
    const fighter = playerFighter(character, run.draft.state, run.data)
    // A character with a spell or a bow starts the fight from as far away as it reaches (fight/approach.ts).
    const engage = character.skillRules.length === 0 ? fighter.attackRangeCells : engageRangeCells(character, fighter, run.data)
    players.push(engage > fighter.attackRangeCells ? { ...fighter, engageRangeCells: engage } : fighter)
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

/**
 * The fight is over at `enc.nowMs`. What the fighters have left goes back to the characters, then rewards or
 * penalty. A party that lost goes to its town to be healed (design 6.4); any other sits down if a member's rule
 * says so, and otherwise looks for the next monster.
 */
function endFight(run: Run, partyRun: PartyRun, enc: Encounter, result: Exclude<EncounterResult, 'ongoing'>): void {
  const party = partyRun.party
  const atMs = enc.nowMs
  writeBackPlayers(run.draft, enc)
  if (result === 'playersWon') giveRewards(run, partyRun, enc, atMs)
  if (result === 'playersDead') takeDeathPenalty(run, partyRun, enc, atMs)
  partyRun.events?.push({ kind: 'encounterEnd', atMs, partyId: party.id, result })

  party.encounter = null
  if (result === 'playersDead') goToTown(run, partyRun, atMs, 'death')
  else if (!beginRest(run, partyRun, atMs)) lookForNextFight(run, partyRun, atMs)
}

/**
 * The HP, SP and statuses the fighters have at the end of the fight become the characters'. Nothing heals between
 * fights but potions, skills, sitting and the town.
 */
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
    // Rich Man Kim (mob.cpp:3086-3088, 3157-3170): both exps x (100 + bonus) / 100.
    const bonus = 100 + (monster.expBonusPercent ?? 0)
    if (winner !== undefined) giveExp(run.draft, run.data, winner.id, Math.trunc(exp.base * bonus / 100), Math.trunc(exp.job * bonus / 100), atMs, partyRun.events)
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
 * The party sits down when the rule list of a living member says `sit` and sitting would give that member
 * something: there is HP or SP to regain and it carries less than half its weight limit. Everyone sits with it
 * (design 6.3: the party waits for its sitting members). Returns false when nobody wants to sit.
 */
function beginRest(run: Run, partyRun: PartyRun, atMs: number): boolean {
  const party = partyRun.party
  const state = run.draft.state
  const sitters: Character[] = []
  let wanted = false
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined || character.hp <= 0) continue
    sitters.push(character)
    if (wanted || character.skillRules.length === 0) continue
    const wantsTo = chooseAction(character, playerFighter(character, state, run.data), null, run.data).kind === 'sit'
    wanted = wantsTo && playerWeightState(character, state, run.data) === 'ok'
  }
  if (!wanted) return false

  party.activity = { kind: 'resting', sinceMs: atMs, nextTickAtMs: firstRestTickAt(atMs) }
  for (const character of sitters) {
    const repaired = repairGear(character)
    if (repaired !== character) putCharacter(run.draft, repaired)
    partyRun.events?.push({ kind: 'sat', atMs, partyId: party.id, characterId: character.id, hp: character.hp, sp: character.sp })
  }
  return true
}

/**
 * One tick of a rest: every living member who carries less than half its weight limit regains its share of HP
 * and SP (`rules/rest.ts`). When nobody who can regenerate has anything left to regain, everyone stands up and
 * the party looks for the next monster.
 */
function restTick(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  if (party.activity.kind !== 'resting') return
  const { sinceMs, nextTickAtMs: atMs } = party.activity
  const tick = restTickNumber(sinceMs, atMs)
  const data = run.data
  let allFull = true
  const sitters: Character[] = []

  for (const id of party.members) {
    const known = run.draft.state.characters[id]
    if (known === undefined || known.hp <= 0) continue
    let character = withoutExpired(known, atMs)
    const state = run.draft.state
    const fighter = playerFighter(character, state, data)
    if (playerWeightState(character, state, data) === 'ok') {
      const share = regenBasisPoints(character)
      const hpGained = Math.min(restGain(fighter.maxHp, share.hp, tick), Math.max(fighter.maxHp - character.hp, 0))
      const spGained = Math.min(restGain(fighter.maxSp, share.sp, tick), Math.max(fighter.maxSp - character.sp, 0))
      if (hpGained > 0 || spGained > 0) {
        character = { ...character, hp: character.hp + hpGained, sp: character.sp + spGained }
        partyRun.events?.push({
          kind: 'regen',
          atMs,
          partyId: party.id,
          characterId: character.id,
          hpGained,
          spGained,
          hp: character.hp,
          sp: character.sp
        })
      }
      if (character.hp < fighter.maxHp || character.sp < fighter.maxSp) allFull = false
    }
    if (character !== known) putCharacter(run.draft, character)
    sitters.push(character)
  }

  if (!allFull) {
    party.activity = { kind: 'resting', sinceMs, nextTickAtMs: atMs + tuning.sitRegenTickMs }
    return
  }
  for (const character of sitters) {
    partyRun.events?.push({ kind: 'stood', atMs, partyId: party.id, characterId: character.id, hp: character.hp, sp: character.sp })
  }
  lookForNextFight(run, partyRun, atMs)
}
