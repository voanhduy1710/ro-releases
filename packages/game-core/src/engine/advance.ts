import type { GameData } from '../data/game-data.ts'
import { openEncounter, startEncounter } from '../fight/encounter.ts'
import type { EncounterResult, GameEvent } from '../fight/events.ts'
import { nextActionAt } from '../fight/schedule.ts'
import { takeNextAction } from '../fight/step.ts'
import { recastBuffs } from '../party/buffs.ts'
import { payKill } from '../party/pay-kill.ts'
import { createRng } from '../rng.ts'
import { firstRestTickAt, regenBasisPoints, restGain, restTickNumber } from '../rules/rest.ts'
import { chooseAction, engageRangeCells } from '../rules/skill-rules.ts'
import type { Character, Combatant, Encounter, GameState, Party, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { openDraft, putCharacter, putParty } from './draft.ts'
import { playerFighter, playerWeightState } from './fighter.ts'
import { worldOver } from './fight-world.ts'
import type { PartyRun, Run } from './party-run.ts'
import { monsterFighters, pickEncounter } from './spawn.ts'
import { arrive, lookForNextFight, serveInTown } from './trips.ts'
import { hasAggressiveJoiners, rollJoiners, startJoiners } from '../fight/joiners.ts'
import type { FightStep } from '../fight/world.ts'
import { countWipeFreeFight, wipeParty } from '../party/wipe.ts'
import { writeBackPlayers } from './write-back.ts'
import { advanceAcrossJobChanges } from '../jobs/job-change.ts'
import { advanceAcrossBossRespawns } from '../bosses/timers.ts'
import { advanceAcrossUpkeep } from '../companions/upkeep.ts'

export type AdvanceOptions = {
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
  // Job changes falling due inside this step are finished at their moment, between steps (jobs/job-change.ts).
  if (options.jobChangesHandled !== true) {
    const stepped = advanceAcrossJobChanges(state, data, until, options.collectEvents !== false, (from, dt) =>
      advance(from, data, dt, watch, { ...options, jobChangesHandled: true })
    )
    if (stepped !== null) return stepped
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
      advance(from, data, dt, watch, { ...options, upkeepHandled: true })
    )
    if (stepped !== null) return stepped
  }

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
    first.dueAt = dueAtOf(first.party)
  }

  for (const done of runs) putParty(run.draft, done.party)
  run.draft.state.clockMs = until
  run.draft.state.rngState = run.rng.state()
  return { state: run.draft.state, events }
}

/**
 * Game time of the next thing a party does; never, for a party that is idle or held. Every activity that ends by
 * itself carries its time in the state and has its line here.
 */
function dueAtOf(party: Party): number {
  if (party.encounter !== null) return nextActionAt(party.encounter)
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

/**
 * The party has found a monster at the moment the search ended. Buffs that ran out (or are about to) are recast
 * first (`recastBuffs`), which takes the casters' time: the fight begins when the slowest caster is done, at once
 * when nothing was cast. A member who died in an earlier fight and has not stood up yet is in the fight too, down,
 * so that an ally can revive it; the fight needs one living member.
 */
function beginFight(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  const map = party.targetMap
  const atMs = party.activity.kind === 'fighting' ? party.activity.nextEncounterAtMs : null
  let startsAtMs = atMs
  if (atMs !== null) {
    for (const id of party.members) {
      const known = run.draft.state.characters[id]
      if (known === undefined || known.hp <= 0) continue
      const character = withoutExpired(known, atMs)
      if (character !== known) putCharacter(run.draft, character)
    }
    if (map !== null) startsAtMs = recastBuffs(run.draft, run.data, party, atMs, partyRun.events)
  }
  const { players, living } = partyFighters(run, party)
  const monsters = map === null ? [] : monsterFighters(pickEncounter(map, run.rng, run.data), run.data)
  if (map === null || startsAtMs === null || !living || monsters.length === 0) {
    // Nobody to fight or nobody to fight with: the party stops until it is given a new map.
    party.activity = { kind: 'idle' }
    return
  }

  const enc = startEncounter(players, monsters, startsAtMs, run.data)
  party.encounter = enc
  party.activity = { kind: 'fighting', nextEncounterAtMs: null }
  partyRun.events?.push({
    kind: 'encounterStart',
    atMs: startsAtMs,
    partyId: party.id,
    map,
    monsters: monsters.map((monster) => ({ id: monster.id, mobId: monster.mobId as number }))
  })
  // Stage 4 Task 3: monsters near enough come too (fight/joiners.ts); on a map with no kind that joins, no roll.
  startJoiners(fightStep(run, partyRun, enc, startsAtMs), map)
}

/** What one moment of a party's fight works with, over the run's state and random source. */
function fightStep(run: Run, partyRun: PartyRun, enc: Encounter, atMs: number): FightStep {
  return { enc, rng: run.rng, data: run.data, atMs, partyId: partyRun.party.id, events: partyRun.events, world: run.world }
}

/**
 * The party's members as fighters, the dead among them (down, so that an ally can revive them), and whether one is
 * alive. A character with a spell or a bow starts the fight from as far away as it reaches (fight/approach.ts).
 */
function partyFighters(run: Run, party: Party): { players: Combatant[]; living: boolean } {
  const players: Combatant[] = []
  let living = false
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character === undefined) continue
    const fighter = playerFighter(character, run.draft.state, run.data)
    const engage = character.skillRules.length === 0 ? fighter.attackRangeCells : engageRangeCells(character, fighter, run.data)
    players.push(engage > fighter.attackRangeCells ? { ...fighter, engageRangeCells: engage } : fighter)
    if (character.hp > 0) living = true
  }
  return { players, living }
}

/**
 * The fight is over at `enc.nowMs`. What the fighters have left goes back to the characters, then rewards or
 * penalty. A party that lost is in its town at once (a wipe, design 6.4, `wipeParty`); any other sits down if a
 * member's rule says so, and otherwise looks for the next monster.
 */
function endFight(run: Run, partyRun: PartyRun, enc: Encounter, result: Exclude<EncounterResult, 'ongoing'>): void {
  const party = partyRun.party
  const atMs = enc.nowMs
  writeBackPlayers(run.draft, enc)
  // Each death already cost its exp, and each kill was paid, at the moment it happened (`FightWorld.died` and
  // `FightWorld.killed`, fight/damage.ts). Only a fight saved by an older version can hold kills not paid yet.
  if (result === 'playersWon') payOldKills(run, partyRun, enc, atMs)
  partyRun.events?.push({ kind: 'encounterEnd', atMs, partyId: party.id, result })

  party.encounter = null
  // A wipe (stage 4 Task 4, party/wipe.ts): the party is in its town at once. Any other end counts as fighting time
  // with no wipe, toward setting a wipe streak back to 0.
  if (result === 'playersDead') {
    wipeParty(partyRun, atMs)
    return
  }
  countWipeFreeFight(party, atMs - enc.startedAtMs)
  if (!beginRest(run, partyRun, atMs)) lookForNextFight(run, partyRun, atMs)
}

/**
 * Kills of a fight saved by a version that paid at the end of a won fight (before the review fixes of stage 4
 * Task 2): a dead monster with no `livingAtKill` entry was not paid. Such kills are paid now, at the end of the
 * won fight as that version did, in the fight's monster order, to the members alive now (`payKill`). Every kill of
 * a fight begun or continued by this version was paid when it died and has its entry, so nothing is paid twice.
 */
function payOldKills(run: Run, partyRun: PartyRun, enc: Encounter, atMs: number): void {
  const living = enc.players.filter((player) => player.hp > 0).map((player) => player.id)
  for (const monster of enc.monsters) {
    if (monster.hp > 0 || enc.livingAtKill?.[monster.id] !== undefined) continue
    const mob = monster.mobId === null ? undefined : run.data.mob(monster.mobId)
    if (mob === undefined) continue
    payKill(run.draft, run.data, run.rng, partyRun.party, mob, enc.damageBy[monster.id] ?? {}, living, atMs, partyRun.events)
  }
}

/**
 * The party sits down when the rule list of a living member says `sit` and sitting would give that member
 * something: there is HP or SP to regain and it carries less than half its weight limit. Everyone sits with it
 * (design 6.3: the party waits for its sitting members). A member who died in a fight the party won stands up at
 * 1 HP now, without the statuses death ended, and rests with it (design 6.4). Returns false when nobody wants to
 * sit.
 */
function beginRest(run: Run, partyRun: PartyRun, atMs: number): boolean {
  const party = partyRun.party
  const state = run.draft.state
  const down: Character[] = []
  let wanted = false
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined) continue
    if (character.hp <= 0) {
      down.push(character)
      continue
    }
    if (wanted || character.skillRules.length === 0) continue
    const wantsTo = chooseAction(character, playerFighter(character, state, run.data), null, run.data).kind === 'sit'
    wanted = wantsTo && playerWeightState(character, state, run.data) === 'ok'
  }
  if (!wanted) return false

  party.activity = { kind: 'resting', sinceMs: atMs, nextTickAtMs: firstRestTickAt(atMs) }
  for (const dead of down) {
    const stood: Character = { ...dead, hp: 1, statuses: {} }
    putCharacter(run.draft, stood)
    partyRun.events?.push({ kind: 'revived', atMs, partyId: party.id, sourceId: stood.id, characterId: stood.id, hp: stood.hp, sp: stood.sp })
  }
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character === undefined || character.hp <= 0) continue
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
    // Wanderers get their look only after this tick's HP is back (`tuning.restJoinPercent`, 0 = never).
    if (ambushRest(run, partyRun, sinceMs, tick <= 1 ? sinceMs : atMs - tuning.sitRegenTickMs, atMs)) return
    party.activity = { kind: 'resting', sinceMs, nextTickAtMs: atMs + tuning.sitRegenTickMs }
    return
  }
  for (const character of sitters) {
    partyRun.events?.push({ kind: 'stood', atMs, partyId: party.id, characterId: character.id, hp: character.hp, sp: character.sp })
  }
  lookForNextFight(run, partyRun, atMs)
}

/**
 * Stage 4 Task 3: aggressive monsters wander in during a rest too. Every `joinRecheckMs` of the rest (counted from
 * `sinceMs`; the checks that fell in (`prevMs`, `atMs`] are rolled at this tick) the map's aggressive kinds are
 * rolled at `restJoinPercent` of the chance (`rollJoiners` 'rest'). If one comes, everyone stands up and a
 * fight begins with the newcomers, who arrive after their walk. Returns true when a fight began. A map with no
 * aggressive kind uses no roll.
 */
function ambushRest(run: Run, partyRun: PartyRun, sinceMs: number, prevMs: number, atMs: number): boolean {
  const party = partyRun.party
  const map = party.targetMap
  if (tuning.restJoinPercent <= 0 || map === null || party.location !== map) return false
  const checks = Math.floor((atMs - sinceMs) / tuning.joinRecheckMs) - Math.floor((prevMs - sinceMs) / tuning.joinRecheckMs)
  if (checks <= 0) return false
  // As at every tick of the rest, statuses that ran out are gone (restTick drops them too).
  for (const id of party.members) {
    const known = run.draft.state.characters[id]
    if (known === undefined || known.hp <= 0) continue
    const character = withoutExpired(known, atMs)
    if (character !== known) putCharacter(run.draft, character)
  }
  const { players, living } = partyFighters(run, party)
  if (!living) return false
  const enc = startEncounter(players, [], atMs, run.data)
  if (!hasAggressiveJoiners(run.data, map, enc)) return false
  const joinedEvents: GameEvent[] = []
  const step: FightStep = { ...fightStep(run, partyRun, enc, atMs), events: partyRun.events === null ? null : joinedEvents }
  for (let n = 0; n < checks && enc.monsters.length === 0; n++) rollJoiners(step, map, 'rest')
  if (enc.monsters.length === 0) return false

  // Everyone stands up and fights.
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character === undefined || character.hp <= 0) continue
    partyRun.events?.push({ kind: 'stood', atMs, partyId: party.id, characterId: character.id, hp: character.hp, sp: character.sp })
  }
  enc.joinCheck = { atMs: atMs + tuning.joinRecheckMs, map }
  party.encounter = enc
  party.activity = { kind: 'fighting', nextEncounterAtMs: null }
  partyRun.events?.push({
    kind: 'encounterStart',
    atMs,
    partyId: party.id,
    map,
    monsters: enc.monsters.map((monster) => ({ id: monster.id, mobId: monster.mobId as number }))
  })
  partyRun.events?.push(...joinedEvents)
  return true
}
