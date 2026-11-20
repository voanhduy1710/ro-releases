import { resolveNormalAttack } from '../combat/physical.ts'
import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter, PartyId } from '../state/types.ts'
import { encounterOutcome, openEncounter } from './encounter.ts'
import type { EncounterResult, GameEvent } from './events.ts'
import { chooseMonsterSkill, tickStatuses, tickZones } from './hooks.ts'
import { fightEndsAt, followingActionAt, nextActionAt, nextActorId } from './schedule.ts'
import { countAttackers, isOnPlayerSide, pickTarget } from './targeting.ts'

export type StepOptions = {
  /** False to leave `events` empty: for long background runs whose blow-by-blow nobody reads. Default true. */
  collectEvents?: boolean
  /** Written on the attack and death events, so a listener with several fights can tell them apart. */
  partyId?: PartyId
}

export type StepResult = { encounter: Encounter; events: GameEvent[]; result: EncounterResult }

/**
 * Runs every action of the fight that is due up to and including game time `untilMs`, in time order. The
 * encounter given is not changed; when nothing was due it is handed back as it is. One call over a long time and
 * many calls over short times give the same encounter, the same events and use the same random rolls.
 */
export function stepEncounter(enc: Encounter, untilMs: number, rng: Rng, data: GameData, options: StepOptions = {}): StepResult {
  const events: GameEvent[] = []
  const decided = encounterOutcome(enc)
  if (decided !== 'ongoing' || nextActionAt(enc) > untilMs) return { encounter: enc, events, result: decided }

  const sink = options.collectEvents === false ? null : events
  const working = openEncounter(enc)
  let result: EncounterResult = 'ongoing'
  while (result === 'ongoing' && nextActionAt(working) <= untilMs) result = takeNextAction(working, rng, data, sink, options.partyId ?? null)
  return { encounter: working, events, result }
}

/**
 * Does the one next thing of the fight - the earliest fighter's action, or the time limit - and moves `nowMs`
 * to it. CHANGES the encounter given: only call it on a copy made by `openEncounter` or on a fresh
 * `startEncounter`. `events` null means nobody is listening; `partyId` is written on the events.
 */
export function takeNextAction(
  enc: Encounter,
  rng: Rng,
  data: GameData,
  events: GameEvent[] | null,
  partyId: PartyId | null = null
): EncounterResult {
  const decided = encounterOutcome(enc)
  if (decided !== 'ongoing') return decided

  const id = nextActorId(enc)
  const limit = fightEndsAt(enc)
  const atMs = id === null ? limit : (enc.next[id] as number)
  if (id === null || atMs >= limit) {
    enc.nowMs = limit
    return 'timeout'
  }
  enc.nowMs = atMs

  // The hooks of contract A9, in the agreed order. Empty in stage 2.
  tickStatuses(enc, atMs)
  tickZones(enc, atMs)

  const actor = fighterById(enc, id)
  if (actor === undefined || actor.hp <= 0) {
    delete enc.next[id]
    return encounterOutcome(enc)
  }
  enc.next[id] = followingActionAt(actor, atMs)
  if (actor.kind === 'monster' && chooseMonsterSkill(enc, actor, rng, data)) return encounterOutcome(enc)

  const target = pickTarget(enc, actor)
  if (target !== null) normalAttack(enc, actor, target, atMs, rng, data, events, partyId)
  return encounterOutcome(enc)
}

function fighterById(enc: Encounter, id: string): Combatant | undefined {
  for (const fighter of enc.players) if (fighter.id === id) return fighter
  for (const fighter of enc.monsters) if (fighter.id === id) return fighter
  return undefined
}

function normalAttack(
  enc: Encounter,
  actor: Combatant,
  target: Combatant,
  atMs: number,
  rng: Rng,
  data: GameData,
  events: GameEvent[] | null,
  partyId: PartyId | null
): void {
  const attack = resolveNormalAttack(actor, target, rng, data)
  const damage = attack.damage + attack.leftHandDamage
  // What the target really lost: a blow cannot take more HP than is left (status_damage, status.cpp:1534).
  const taken = Math.min(damage, target.hp)
  target.hp -= taken
  if (taken > 0) recordDamage(enc, actor, target, taken)

  const killed = target.hp <= 0
  events?.push({
    kind: 'attack',
    atMs,
    partyId,
    sourceId: actor.id,
    targetId: target.id,
    outcome: attack.outcome,
    damage,
    hits: attack.hits,
    leftHandDamage: attack.leftHandDamage,
    targetHp: target.hp,
    killed
  })
  if (!killed) return

  delete enc.next[target.id]
  events?.push({ kind: 'death', atMs, partyId, id: target.id })
  // Whoever was attacking the dead fighter turns to someone else, and the dead one attacks nobody.
  countAttackers(enc, data)
}

/** Keeps `damageBy` (players hitting a monster) and `tankedBy` (a monster hitting players). */
function recordDamage(enc: Encounter, actor: Combatant, target: Combatant, taken: number): void {
  const actorIsPlayerSide = isOnPlayerSide(enc, actor)
  const records = actorIsPlayerSide ? enc.damageBy : enc.tankedBy
  const monsterId = actorIsPlayerSide ? target.id : actor.id
  const characterId = actorIsPlayerSide ? actor.id : target.id
  const record = (records[monsterId] ??= {})
  record[characterId] = (record[characterId] ?? 0) + taken
}
