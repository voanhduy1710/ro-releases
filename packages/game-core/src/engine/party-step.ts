import type { GameData } from '../data/game-data.ts'
import { advanceBossQueue } from '../bosses/queue.ts'
import { stepRoam } from '../roam.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { EncounterResult, GameEvent } from '../fight/events.ts'
import { nextActionAt } from '../fight/schedule.ts'
import { takeNextAction } from '../fight/step.ts'
import { recastBuffs } from '../party/buffs.ts'
import { partyInFight } from '../party/exp-share.ts'
import { payKill } from '../party/pay-kill.ts'
import { firstRestTickAt, regenBasisPoints, restGain, restTickNumber } from '../rules/rest.ts'
import { chooseAction, engageRangeCells } from '../rules/skill-rules.ts'
import type { Character, Combatant, Encounter, GameState, Party } from '../state/types.ts'
import { nextPartyStatusAt, tickPartyStatuses } from './party-statuses.ts'
import { repairGear } from '../statuses/gear-break.ts'
import { tuning } from '../tuning.ts'
import { putCharacter } from './draft.ts'
import { playerFighter, playerWeightState } from './fighter.ts'
import type { PartyRun, Run } from './party-run.ts'
import { monsterFighters, pickEncounter } from './spawn.ts'
import { arrive, lookForNextFight, serveInTown } from './trips.ts'
import { hasAggressiveJoiners, rollJoiners, startJoiners } from '../fight/joiners.ts'
import type { FightStep } from '../fight/world.ts'
import { countWipeFreeFight, wipeParty } from '../party/wipe.ts'
import { writeBackPlayers } from './write-back.ts'
import { afterBossFight, huntedBoss, markBossFight, waitForBossAt } from '../bosses/hunt.ts'
import { companionFighters, restCompanions } from '../companions/combatant.ts'
import { tameOrdersOf } from '../companions/fields.ts'
import { hireAtFightStart } from '../companions/mercenary.ts'
import { tryTame } from '../companions/pets.ts'

/**
 * One party's next thing, blow by blow: the part of `advance` (engine/advance.ts) that works out a watched party,
 * and that the measurement of rates (background/measure.ts) runs on a scratch copy. Moved here unchanged from
 * advance.ts in stage 4 Task 6 so that both can use it.
 */

/**
 * Game time of the next thing a party does; never, for a party that is idle or held. Every activity that ends by
 * itself carries its time in the state and has its line here.
 */
export function dueAtOf(party: Party, state?: GameState): number {
  // Stage 5: statuses that tick or end outside a fight (Berserk, Regeneration...) share the party's clock.
  const statusAt = state === undefined ? Infinity : nextPartyStatusAt(party, state)
  return Math.min(party.encounter === null ? activityDueAt(party) : nextActionAt(party.encounter), statusAt)
}

function activityDueAt(party: Party): number {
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

export function doNext(run: Run, partyRun: PartyRun): void {
  const enc = partyRun.party.encounter
  // During a fight only a watched party ticks the members outside it: a background party is due for the fight's next
  // action alone (`dueAtOf` without the state), so a tick here would depend on where the calls are cut.
  if (nextPartyStatusAt(partyRun.party, run.draft.state) <= partyRun.dueAt && (enc === null || partyRun.background === undefined)) {
    tickPartyStatuses(run, partyRun, partyRun.dueAt)
    return
  }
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
  if (advanceBossQueue(run, partyRun, partyRun.dueAt, false)) return
  if (stepRoam(run, partyRun, partyRun.dueAt)) return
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
  let { players, living } = partyFighters(run, party)
  // Stage 6 Task 3 (bosses/hunt.ts): a hunting party on its boss's map meets the boss itself while it is alive.
  const boss = map === null || startsAtMs === null ? null : huntedBoss(run.draft.state, run.data, party, startsAtMs)
  const mobIds = map === null ? [] : boss !== null ? [boss.mobId] : pickEncounter(map, run.rng, run.data)
  let monsters = monsterFighters(mobIds, run.data)
  // Stage 6 Tasks 4b, 6: mercenaries replaced, then a reserved taming item used on the monster met.
  if (map !== null && startsAtMs !== null && living && monsters.length > 0 && companionsAtFightStart(run, partyRun, startsAtMs)) {
    const tamed = tameAtFightStart(run, partyRun, monsters, startsAtMs)
    if (tamed !== monsters) {
      monsters = tamed
      if (monsters.length === 0) {
        // The monster met became a pet: the party looks for the next one.
        lookForNextFight(run, partyRun, startsAtMs)
        return
      }
    }
    ;({ players, living } = partyFighters(run, party))
  }
  if (map === null || startsAtMs === null || !living || monsters.length === 0) {
    const waitUntil = living && startsAtMs !== null ? waitForBossAt(run.draft.state, run.data, party) : null
    if (waitUntil !== null && startsAtMs !== null && waitUntil > startsAtMs) {
      // A map with nothing but its boss: the hunting party waits there for the respawn.
      party.activity = { kind: 'fighting', nextEncounterAtMs: waitUntil }
      return
    }
    // Nobody to fight or nobody to fight with: the party stops until it is given a new map.
    party.activity = { kind: 'idle' }
    return
  }

  const enc = startEncounter(players, monsters, startsAtMs, run.data)
  if (boss !== null) markBossFight(enc, boss)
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
  let companions: Combatant[] | null = null
  let living = false
  for (const id of party.members) {
    const character = run.draft.state.characters[id]
    if (character === undefined) continue
    const fighter = playerFighter(character, run.draft.state, run.data)
    const engage = character.skillRules.length === 0 ? fighter.attackRangeCells : engageRangeCells(character, fighter, run.data)
    const member = engage > fighter.attackRangeCells ? { ...fighter, engageRangeCells: engage } : fighter
    players.push(member)
    if (character.hp > 0) living = true
    // Stage 6 Task 4 (companions/combatant.ts): a living member's homunculus and mercenary fight beside it.
    if (character.hp > 0 && (character.homunculus != null || character.mercenary != null)) {
      for (const companion of companionFighters(character, member, run.data)) (companions ??= []).push(companion)
    }
  }
  // After the members, so that a party without companions is the same fight as before.
  if (companions !== null) players.push(...companions)
  return { players, living }
}

/**
 * Stage 6 Task 6: at a fight start, every member with an `autoRenew` order and no mercenary (it died, or a renewal
 * could not be paid) hires one now (`hireAtFightStart`). A new contract has an upkeep time of its own, so `advance`
 * is told (`upkeepChanged`). Returns true when the fighters may have to be worked out again: a mercenary was
 * hired, or a taming item is reserved (`tameAtFightStart`).
 */
function companionsAtFightStart(run: Run, partyRun: PartyRun, atMs: number): boolean {
  let hired = false
  for (const id of partyRun.party.members) {
    if (hireAtFightStart(run.draft, run.data, id, atMs, partyRun.events)) hired = true
  }
  if (hired) run.world.upkeepChanged?.()
  return hired || tameOrdersOf(run.draft.state).length > 0
}

/**
 * Stage 6 Task 4b: a member of the party reserved a taming item for the monster the fight starts against (the
 * fight's first one): the item is used on it now, at full HP (`tuning.tameAtHpPercent`; only 100, the fight start, is
 * built), by `tryTame`. A tamed monster leaves the fight (it is the new pet, out with the tamer when the tamer had
 * none: its hunger ticks start, so `advance` is told). Returns the monsters left; the very same list when no item
 * was used or the taming failed.
 */
function tameAtFightStart(run: Run, partyRun: PartyRun, monsters: Combatant[], atMs: number): Combatant[] {
  const orders = tameOrdersOf(run.draft.state)
  const first = monsters[0]
  if (orders.length === 0 || first === undefined || first.mobId === null) return monsters
  const party = partyRun.party
  const order = orders.find(
    (o) => o.mobId === first.mobId && party.members.includes(o.characterId) && (run.draft.state.characters[o.characterId]?.hp ?? 0) > 0
  )
  if (order === undefined) return monsters
  const tried = tryTame(run.draft, run.data, run.rng, order, tuning.tameAtHpPercent, atMs)
  partyRun.events?.push(tried)
  if (!tried.success) return monsters
  run.world.upkeepChanged?.()
  return monsters.slice(1)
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
  if (party.roam?.active) party.roam = { ...party.roam, kills: party.roam.kills + enc.monsters.filter(m => m.hp <= 0).length }
  // Stage 6 Task 3: the fight in which a hunt's boss died ends the hunt; a party that won leaves at once.
  const leftAfterBoss = afterBossFight(run, partyRun, enc, result !== 'playersDead', atMs)
  // A wipe (stage 4 Task 4, party/wipe.ts): the party is in its town at once. Any other end counts as fighting time
  // with no wipe, toward setting a wipe streak back to 0.
  if (result === 'playersDead') {
    wipeParty(partyRun, atMs)
    return
  }
  countWipeFreeFight(party, atMs - enc.startedAtMs)
  if (partyRun.party !== party) {
    partyRun.party.wipeStreak = party.wipeStreak
    partyRun.party.wipeFreeFightMs = party.wipeFreeFightMs ?? 0
  }
  if (leftAfterBoss) return
  if (stepRoam(run, partyRun, atMs)) return
  if (!beginRest(run, partyRun, atMs)) lookForNextFight(run, partyRun, atMs)
}

/**
 * Kills of a fight saved by a version that paid at the end of a won fight (before the review fixes of stage 4
 * Task 2): a dead monster with no `livingAtKill` entry was not paid. Such kills are paid now, at the end of the
 * won fight as that version did, in the fight's monster order, to the members alive now (`payKill`). Every kill of
 * a fight begun or continued by this version was paid when it died and has its entry, so nothing is paid twice.
 */
function payOldKills(run: Run, partyRun: PartyRun, enc: Encounter, atMs: number): void {
  const living = enc.players.filter((player) => player.hp > 0 && player.kind === 'player').map((player) => player.id)
  for (const monster of enc.monsters) {
    if (monster.hp > 0 || enc.livingAtKill?.[monster.id] !== undefined) continue
    const mob = monster.mobId === null ? undefined : run.data.mob(monster.mobId)
    if (mob === undefined) continue
    payKill(run.draft, run.data, run.rng, partyInFight(partyRun.party, enc), mob, enc.damageBy[monster.id] ?? {}, enc.tankedBy[monster.id] ?? {}, living, atMs, partyRun.events, monster.expBonusPercent ?? 0)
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
    const found = run.draft.state.characters[id]
    if (found === undefined || found.hp <= 0) continue
    // Plan default (`tuning.gearRepairsAtRest`): broken gear is repaired when the party sits.
    const character = repairGear(found)
    if (character !== found) putCharacter(run.draft, character)
    partyRun.events?.push({ kind: 'sat', atMs, partyId: party.id, characterId: character.id, hp: character.hp, sp: character.sp })
  }
  return true
}

/**
 * What one tick of a rest at `atMs` gives: every living member who carries less than half its weight limit regains its
 * share of HP and SP (`rules/rest.ts`). `allFull` when nobody who can regenerate has anything left to regain; `sitters`
 * are the living members as they are now. The rest of a party nobody watches is worked out with it too when a member
 * gets nothing in a pool that is not full (`finishRest`, background/apply.ts).
 */
export function restMembers(run: Run, party: Party, events: GameEvent[] | null, atMs: number, tick: number): { allFull: boolean; sitters: Character[] } {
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
        events?.push({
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
      // A pool whose share is 0 (Berserk, Fury/Asura, a Regeneration lock) never fills, so it is not waited for.
      if ((share.hp > 0 && character.hp < fighter.maxHp) || (share.sp > 0 && character.sp < fighter.maxSp)) allFull = false
    }
    if (character !== known) putCharacter(run.draft, character)
    // Stage 6 Task 4: its companions rest with it (they do not keep the party sitting).
    if (character.homunculus != null || character.mercenary != null) restCompanions(run.draft, data, character, tick)
    sitters.push(character)
  }
  return { allFull, sitters }
}

/**
 * One tick of a rest (`restMembers`). When nobody who can regenerate has anything left to regain, everyone stands up
 * and the party looks for the next monster.
 */
function restTick(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  if (party.activity.kind !== 'resting') return
  const { sinceMs, nextTickAtMs: atMs } = party.activity
  const tick = restTickNumber(sinceMs, atMs)
  const { allFull, sitters } = restMembers(run, party, partyRun.events, atMs, tick)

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
